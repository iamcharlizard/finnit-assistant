import { Injectable, Logger } from '@nestjs/common';
import { changedUserFields } from '@finnit/rules/sync-fields';

import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import { isSyncedTable, rowVersion } from '../../common/sync/versioning';
import { PrismaService } from '../../services/prisma.service';
import { AccountsService } from '../accounts/accounts.service';
import { BudgetsService } from '../budgets/budgets.service';
import { CategoriesService } from '../categories/categories.service';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import { MerchantRulesService } from '../categorization/merchant-rules.service';
import { ContactsService } from '../contacts/contacts.service';
import { CardInstallmentsService } from '../debts/card-installments.service';
import { ChargeScheduleService } from '../debts/charge-schedule.service';
import { DebtsService } from '../debts/debts.service';
import { LenderPaymentsService } from '../debts/lender-payments.service';
import { InstallmentsReversalService } from '../debts/installments-reversal.service';
import { LoansService } from '../debts/loans.service';
import { DuplicatesService } from '../duplicates/duplicates.service';
import { GoalsService } from '../goals/goals.service';
import { RecurringMatchesService } from '../recurring-expenses/recurring-matches.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { TransactionsService } from '../transactions/transactions.service';
import { TransferSuggestionsService } from '../transfers/transfer-suggestions.service';
import { TransfersService } from '../transfers/transfers.service';
import { buildHandlers, type Handlers } from './handlers';
import { SyncChangesService, type SyncRowOut } from './sync-changes.service';
import {
  errorCode,
  isCreate,
  isUniqueViolation,
  primaryKeyViolation,
  refusal,
} from './sync-errors';
import { VIRTUAL_ID, type SyncOp, type SyncOpResult } from './sync-op';
import { claimOp, dropOp, onlyMine, recordOp } from './sync-op-log';

export type { SyncOp, SyncOpResult, SyncOpStatus } from './sync-op';

/** Ops whose handler may answer with a row other than the device's id. */
const MAY_MAP_ID = new Set(['Contact.create']);

/** At most this many changes per push. */
export const MAX_PUSH_OPS = 100;

/**
 * Applies what a device changed offline: each change in order, through the
 * same services the app's online mutations use (one home for the rules),
 * each in its own database transaction. A change sent again (same opId)
 * gets its first answer back. A change to a row that moved on the server
 * since the device saw it is a CONFLICT only when someone changed what the
 * user edits; otherwise it applies on top.
 */
@Injectable()
export class SyncPushService {
  private readonly logger = new Logger(SyncPushService.name);
  private readonly handlers: Handlers;

  constructor(
    private readonly prisma: PrismaService,
    private readonly changes: SyncChangesService,
    transactions: TransactionsService,
    transfers: TransfersService,
    accounts: AccountsService,
    categories: CategoriesService,
    duplicates: DuplicatesService,
    recurringExpenses: RecurringExpensesService,
    debts: DebtsService,
    loans: LoansService,
    cardInstallments: CardInstallmentsService,
    chargeSchedule: ChargeScheduleService,
    budgets: BudgetsService,
    goals: GoalsService,
    aliases: MerchantAliasesService,
    rules: MerchantRulesService,
    contacts: ContactsService,
    suggestions: TransferSuggestionsService,
    recurringMatches: RecurringMatchesService,
    lenderPayments: LenderPaymentsService,
    reversals: InstallmentsReversalService,
  ) {
    this.handlers = buildHandlers({
      prisma,
      transactions,
      transfers,
      accounts,
      categories,
      duplicates,
      recurring: recurringExpenses,
      debts,
      loans,
      cardInstallments,
      chargeSchedule,
      budgets,
      goals,
      aliases,
      rules,
      contacts,
      suggestions,
      recurringMatches,
      lenderPayments,
      reversals,
    });
  }

  /** The changes this push can run (the devices' registry test reads it). */
  supported(): string[] {
    return Object.keys(this.handlers);
  }

  async push(
    userId: string,
    deviceId: string,
    ops: SyncOp[],
  ): Promise<SyncOpResult[]> {
    const results: SyncOpResult[] = [];
    for (const op of ops) {
      results.push(await this.apply(userId, deviceId, op));
    }
    return results;
  }

  /**
   * Runs one change once: its opId is claimed first (a unique row), so a
   * second push of the same change (two sends at once, a resend after a
   * dropped answer) waits for, or gets, the first one's answer instead of
   * running it again. A claim left by a run cut short is taken over.
   */
  private async apply(
    userId: string,
    deviceId: string,
    op: SyncOp,
  ): Promise<SyncOpResult> {
    const answered = await claimOp(this.prisma, userId, deviceId, op);
    if (answered) return answered;

    let result: SyncOpResult;
    try {
      result = await this.run(userId, deviceId, op);
    } catch (error) {
      this.logger.warn(
        `Sync op ${op.entity}.${op.kind} crashed: ${String(error)}`,
      );
      result = {
        opId: op.opId,
        status: 'RETRY',
        message: error instanceof Error ? error.message : null,
      };
    }
    // A transient failure is not kept: the device sends it again.
    if (result.status === 'RETRY') {
      await dropOp(this.prisma, userId, op.opId);
      return result;
    }
    await recordOp(this.prisma, userId, op.opId, result).catch(
      (error: unknown) =>
        this.logger.warn(`Sync op ${op.opId} not recorded: ${String(error)}`),
    );
    // What the device gets: the versions are the server's bookkeeping.
    const { baseVersion: _base, ...answer } = result;
    void _base;
    return answer;
  }

  private async run(
    userId: string,
    deviceId: string,
    op: SyncOp,
    retried = false,
    /** The version the device made it on (a retry runs it on the server's). */
    sentBase: number | null = op.baseVersion ?? null,
  ): Promise<SyncOpResult> {
    const key = `${op.entity}.${op.kind}`;
    const handler = this.handlers[key];
    if (!handler) {
      return {
        opId: op.opId,
        status: 'REJECTED',
        code: 'UNSUPPORTED',
        message: `${key} can't sync yet`,
      };
    }
    try {
      const done = await handler(userId, op, {
        expectedVersion: op.baseVersion,
        clientWrittenAt: op.clientWrittenAt,
      });
      return this.applied(op, done, key, sentBase);
    } catch (error) {
      const code = errorCode(error);
      if (
        code === (ErrorCode.STALE_VERSION as string) &&
        op.entityId &&
        !retried
      ) {
        const server = await this.changes.row(userId, op.entity, op.entityId);
        if (!server) return this.conflict(op, null);
        // The row only moved by this device's own earlier changes (two
        // edits made offline one after the other): not a conflict.
        if (await onlyMine(this.prisma, userId, deviceId, op, server.version)) {
          return this.run(
            userId,
            deviceId,
            { ...op, baseVersion: server.version },
            true,
            sentBase,
          );
        }
        // Only what the user edits counts: a moved balance or a new
        // suggestion isn't a reason to ask.
        const changed = op.baseValues
          ? changedUserFields(op.entity, op.baseValues, server.data)
          : ['?'];
        if (changed.length === 0) {
          return this.run(
            userId,
            deviceId,
            { ...op, baseVersion: server.version },
            true,
            sentBase,
          );
        }
        return this.conflict(op, server);
      }
      if (
        code === (ErrorCode.DELETED as string) ||
        (code === (ErrorCode.NOT_FOUND as string) &&
          op.kind !== 'create' &&
          op.entityId)
      ) {
        const server = op.entityId
          ? await this.changes.row(userId, op.entity, op.entityId)
          : null;
        if (!server && op.kind === 'delete')
          return { opId: op.opId, status: 'APPLIED' };
        if (!server) return this.conflict(op, null);
      }
      // The device's id is already in use by its own row: this create (or
      // a part of it) was applied before.
      if (
        isUniqueViolation(error) &&
        primaryKeyViolation(error) &&
        isCreate(op.kind)
      ) {
        return this.applied(op, null, key, sentBase);
      }
      const refused = refusal(op, code, error);
      if (refused) return refused;
      this.logger.warn(
        `Sync op ${op.entity}.${op.kind} failed: ${String(error)}`,
      );
      return {
        opId: op.opId,
        status: 'RETRY',
        message: error instanceof Error ? error.message : null,
      };
    }
  }

  /** APPLIED, with the row's id when the server's differs and its version now. */
  private async applied(
    op: SyncOp,
    done: unknown,
    key: string,
    /** Recorded as the change's base: what the device sent, so its next edits are recognized. */
    sentBase: number | null,
  ): Promise<SyncOpResult> {
    const returned = (done as { id?: unknown } | null)?.id;
    const mapsId =
      (MAY_MAP_ID.has(key) || op.kind === 'restore') &&
      typeof returned === 'string' &&
      returned !== op.entityId;
    const rowId = mapsId ? returned : (op.entityId ?? null);
    const version =
      rowId && isSyncedTable(op.entity) && !rowId.startsWith(VIRTUAL_ID)
        ? await rowVersion(this.prisma, op.entity, rowId).catch(() => null)
        : null;
    return {
      opId: op.opId,
      status: 'APPLIED',
      ...(mapsId && { realId: returned }),
      version,
      baseVersion: sentBase,
    };
  }

  private conflict(op: SyncOp, server: SyncRowOut | null): SyncOpResult {
    return {
      opId: op.opId,
      status: 'CONFLICT',
      serverRow: server,
      deleted: server === null,
    };
  }
}
