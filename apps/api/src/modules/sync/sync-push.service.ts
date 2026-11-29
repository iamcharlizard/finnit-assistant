import { Injectable, Logger } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { GraphQLError } from 'graphql';
import { changedUserFields } from '@finnit/rules/sync-fields';

import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import {
  expectVersion,
  type SyncedTable,
  type SyncWrite,
} from '../../common/sync/versioning';
import { PrismaService } from '../../services/prisma.service';
import { AccountsService } from '../accounts/accounts.service';
import {
  CreateAccountInput,
  UpdateAccountInput,
} from '../accounts/dto/account.dto';
import { CategoriesService } from '../categories/categories.service';
import {
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../categories/dto/category.dto';
import {
  MerchantAliasInput,
  TransactionAliasInput,
} from '../categorization/dto/merchant-alias.dto';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import { MerchantRulesService } from '../categorization/merchant-rules.service';
import { ContactsService } from '../contacts/contacts.service';
import { CreateContactInput } from '../contacts/dto/contact.dto';
import { BudgetsService } from '../budgets/budgets.service';
import {
  BudgetFromTemplateInput,
  CreateBudgetInput,
  UpdateBudgetInput,
} from '../budgets/dto/budget.dto';
import { CardInstallmentsService } from '../debts/card-installments.service';
import { DebtsService } from '../debts/debts.service';
import {
  AddDebtChargeInput,
  CreateDebtInput,
  CreateDebtPaymentInput,
  RecordDebtPaymentInput,
  UpdateCardInstallmentInput,
  UpdateDebtChargeInput,
  UpdateDebtInput,
  UpdateLoanInput,
} from '../debts/dto/debt.dto';
import { LoansService } from '../debts/loans.service';
import {
  CreateGoalContributionInput,
  CreateGoalInput,
  UpdateGoalInput,
} from '../goals/dto/goal.dto';
import { GoalsService } from '../goals/goals.service';
import { DuplicatesService } from '../duplicates/duplicates.service';
import {
  CreateRecurringExpenseInput,
  UpdateRecurringExpenseInput,
} from '../recurring-expenses/dto/recurring-expense.dto';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { toDateOnly } from '../recurring-expenses/schedule.util';
import {
  CreateTransactionInput,
  UpdateTransactionInput,
} from '../transactions/dto/transaction.dto';
import { TransactionsService } from '../transactions/transactions.service';
import { ResolveTransferSuggestionInput } from '../transfers/dto/transfer-suggestion.dto';
import { CreateTransferInput } from '../transfers/dto/transfer.dto';
import { TransferSuggestionsService } from '../transfers/transfer-suggestions.service';
import { TransfersService } from '../transfers/transfers.service';
import { SyncChangesService, type SyncRowOut } from './sync-changes.service';

/** One change a device made offline, in the order it made them. */
export interface SyncOp {
  opId: string;
  entity: string;
  /** create | update | delete | a command name (e.g. setAlias). */
  kind: string;
  entityId?: string | null;
  args?: Record<string, unknown> | null;
  /** The version the device edited (updates, deletes, commands). */
  baseVersion?: number | null;
  /** The row as the device last had it from the server (decides real conflicts). */
  baseValues?: Record<string, unknown> | null;
  clientWrittenAt: Date;
}

export type SyncOpStatus = 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'RETRY';

export interface SyncOpResult {
  opId: string;
  status: SyncOpStatus;
  /** REJECTED: why (INSUFFICIENT_BALANCE, VALIDATION_ERROR, NOT_FOUND…). */
  code?: string | null;
  message?: string | null;
  /** CONFLICT: the row as it is on the server now (null when deleted). */
  serverRow?: SyncRowOut | null;
  deleted?: boolean | null;
  /** APPLIED create that matched an existing row: the server's id for it. */
  realId?: string | null;
}

type Handler = (
  userId: string,
  op: SyncOp,
  sync: SyncWrite,
) => Promise<unknown>;

/** Codes that are a decision about the change itself: retrying won't help. */
const REJECT_CODES = new Set<string>([
  ErrorCode.VALIDATION_ERROR,
  ErrorCode.FORBIDDEN,
  ErrorCode.NOT_FOUND,
  ErrorCode.CONFLICT,
  ErrorCode.INSUFFICIENT_BALANCE,
  ErrorCode.INVALID_ACCOUNT_TYPE,
  ErrorCode.TRANSFER_SAME_ACCOUNT,
  ErrorCode.BUDGET_EXCEEDED,
  ErrorCode.GOAL_ALREADY_REACHED,
  ErrorCode.DEBT_OVERPAYMENT,
  ErrorCode.PRIVACY_LOCKED,
  'BAD_USER_INPUT',
]);

/** Prefix of the ids devices give scheduled payments the server hadn't generated. */
const VIRTUAL_ID = 'v~';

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
  private readonly handlers: Record<string, Handler>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly changes: SyncChangesService,
    transactions: TransactionsService,
    transfers: TransfersService,
    accounts: AccountsService,
    categories: CategoriesService,
    duplicates: DuplicatesService,
    private readonly recurringExpenses: RecurringExpensesService,
    debts: DebtsService,
    loans: LoansService,
    cardInstallments: CardInstallmentsService,
    budgets: BudgetsService,
    goals: GoalsService,
    aliases: MerchantAliasesService,
    rules: MerchantRulesService,
    contacts: ContactsService,
    suggestions: TransferSuggestionsService,
  ) {
    const recurring = this.recurringExpenses;
    /** An edit or delete of a row the device saw at some version. */
    const checked =
      (table: SyncedTable, write: Handler): Handler =>
      async (userId, op, sync) => {
        if (op.entityId && !op.entityId.startsWith(VIRTUAL_ID)) {
          await expectVersion(
            this.prisma,
            table,
            op.entityId,
            sync.expectedVersion,
          );
        }
        return write(userId, op, sync);
      };
    this.handlers = {
      'Transaction.create': async (userId, op, sync) => {
        const created = await transactions.create(
          userId,
          await input(CreateTransactionInput, op.args?.input),
          { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
        );
        await duplicates.detect(userId, [created.id]);
        return created;
      },
      'Transaction.update': async (userId, op, sync) =>
        transactions.update(
          required(op.entityId),
          userId,
          await input(UpdateTransactionInput, op.args?.input),
          sync,
        ),
      'Transaction.delete': (userId, op, sync) =>
        transactions.delete(required(op.entityId), userId, sync),
      // Deleted on another device, kept by the user here: it comes back as
      // a new movement with what the device had.
      'Transaction.restore': async (userId, op, sync) => {
        const row = (op.args?.row ?? {}) as Record<string, unknown>;
        if (row.type !== 'expense' && row.type !== 'income') {
          throw new GraphQLError(
            'Only an expense or an income can be restored',
            {
              extensions: { code: ErrorCode.VALIDATION_ERROR },
            },
          );
        }
        const created = await transactions.create(
          userId,
          await input(CreateTransactionInput, {
            accountId: row.accountId,
            categoryId: row.categoryId ?? undefined,
            type: row.type,
            amount: Number(row.amount),
            currency: row.currency,
            txnDate: String(row.txnDate),
            description: row.description ?? undefined,
            merchantName: row.merchantName ?? undefined,
            isPending: Boolean(row.isPending),
          }),
          { clientWrittenAt: sync.clientWrittenAt },
        );
        if (typeof row.notes === 'string' && row.notes) {
          await transactions.update(
            created.id,
            userId,
            await input(UpdateTransactionInput, { notes: row.notes }),
          );
        }
        return created;
      },
      'Transaction.setAlias': async (userId, op) =>
        transactions.setAlias(
          required(op.entityId),
          userId,
          await input(TransactionAliasInput, op.args?.input),
        ),
      'Transfer.create': async (userId, op, sync) =>
        transfers.create(
          userId,
          await input(CreateTransferInput, op.args?.input),
          {
            id: required(op.entityId),
            fromTxnId: optionalId(op.args?.fromTxnId),
            toTxnId: optionalId(op.args?.toTxnId),
            clientWrittenAt: sync.clientWrittenAt,
          },
        ),
      'Transfer.delete': (userId, op, sync) =>
        transfers.delete(userId, required(op.entityId), sync),
      'Account.create': async (userId, op, sync) =>
        accounts.create(
          userId,
          await input(CreateAccountInput, op.args?.input),
          {
            id: required(op.entityId),
            openingTxnId: optionalId(op.args?.openingTxnId),
            clientWrittenAt: sync.clientWrittenAt,
          },
        ),
      'Account.update': async (userId, op, sync) =>
        accounts.update(
          required(op.entityId),
          userId,
          await input(UpdateAccountInput, op.args?.input),
          sync,
        ),
      'Account.delete': (userId, op, sync) =>
        accounts.delete(required(op.entityId), userId, sync),
      'Category.create': async (userId, op, sync) =>
        categories.create(
          userId,
          await input(CreateCategoryInput, op.args?.input),
          {
            id: required(op.entityId),
            clientWrittenAt: sync.clientWrittenAt,
          },
        ),
      'Category.update': async (userId, op, sync) =>
        categories.update(
          required(op.entityId),
          userId,
          await input(UpdateCategoryInput, op.args?.input),
          sync,
        ),
      'Category.delete': (userId, op, sync) =>
        categories.delete(
          required(op.entityId),
          userId,
          optionalId(op.args?.moveToId) ?? null,
          sync,
        ),

      'RecurringExpense.create': async (userId, op, sync) =>
        recurring.create(
          userId,
          await input(CreateRecurringExpenseInput, op.args?.input),
          { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
        ),
      'RecurringExpense.update': checked(
        'RecurringExpense',
        async (userId, op) =>
          recurring.update(
            required(op.entityId),
            userId,
            await input(UpdateRecurringExpenseInput, op.args?.input),
          ),
      ),
      'RecurringExpense.delete': checked('RecurringExpense', (userId, op) =>
        recurring.delete(required(op.entityId), userId),
      ),
      'RecurringOccurrence.pay': checked(
        'RecurringOccurrence',
        async (userId, op) =>
          recurring.markOccurrencePaid(
            await this.occurrenceId(userId, op),
            userId,
            optionalId(op.args?.transactionId),
          ),
      ),
      'RecurringOccurrence.skip': checked(
        'RecurringOccurrence',
        async (userId, op) =>
          recurring.skipOccurrence(await this.occurrenceId(userId, op), userId),
      ),
      'RecurringOccurrence.reopen': checked(
        'RecurringOccurrence',
        async (userId, op) =>
          recurring.reopenOccurrence(
            await this.occurrenceId(userId, op),
            userId,
          ),
      ),
      'RecurringOccurrence.reschedule': checked(
        'RecurringOccurrence',
        async (userId, op) =>
          loans.reschedulePayment(
            userId,
            await this.occurrenceId(userId, op),
            new Date(String(op.args?.dueDate)),
          ),
      ),
      'RecurringOccurrence.updateCardInstallment': checked(
        'RecurringOccurrence',
        async (userId, op) =>
          cardInstallments.updateInstallment(
            userId,
            await input(UpdateCardInstallmentInput, {
              ...((op.args?.input as object | undefined) ?? {}),
              occurrenceId: await this.occurrenceId(userId, op),
            }),
          ),
      ),

      'Debt.create': async (userId, op, sync) => {
        const value = await input(CreateDebtInput, op.args?.input);
        value.lenderContactId = await this.contactRef(
          userId,
          value.lenderContactId,
        );
        const ids = {
          id: value.mergeIntoDebtId ? undefined : required(op.entityId),
          clientWrittenAt: sync.clientWrittenAt,
        };
        return value.loanType
          ? loans.create(userId, value, undefined, ids)
          : debts.create(userId, value, ids);
      },
      'Debt.update': checked('Debt', async (userId, op) =>
        debts.update(
          required(op.entityId),
          userId,
          await input(UpdateDebtInput, op.args?.input),
        ),
      ),
      'Debt.updateLoan': checked('Debt', async (userId, op) => {
        const value = await input(UpdateLoanInput, op.args?.input);
        value.lenderContactId = await this.contactRef(
          userId,
          value.lenderContactId,
        );
        return loans.update(userId, required(op.entityId), value);
      }),
      'Debt.delete': checked('Debt', (userId, op) =>
        debts.delete(required(op.entityId), userId),
      ),
      'Debt.recordPayment': async (userId, op, sync) => {
        const value = await input(RecordDebtPaymentInput, op.args?.input);
        if (value.occurrenceId)
          value.occurrenceId = await this.occurrenceRef(
            userId,
            value.occurrenceId,
          );
        if (value.occurrenceIds) {
          value.occurrenceIds = await Promise.all(
            value.occurrenceIds.map((id) => this.occurrenceRef(userId, id)),
          );
        }
        return loans.recordPayment(userId, value, {
          transactionId: optionalId(op.args?.transactionId),
          paymentId: optionalId(op.args?.paymentId),
          clientWrittenAt: sync.clientWrittenAt,
        });
      },
      'Debt.createPayment': async (userId, op) =>
        debts.createPayment(
          userId,
          await input(CreateDebtPaymentInput, op.args?.input),
          {
            paymentId: optionalId(op.args?.paymentId),
          },
        ),
      'Debt.addCharge': async (userId, op) =>
        loans.addCharge(
          userId,
          await input(AddDebtChargeInput, op.args?.input),
        ),
      'DebtCharge.update': checked('DebtCharge', async (userId, op) =>
        loans.updateCharge(
          userId,
          required(op.entityId),
          await input(UpdateDebtChargeInput, op.args?.input),
        ),
      ),
      'DebtCharge.delete': checked('DebtCharge', (userId, op) =>
        loans.deleteCharge(userId, required(op.entityId)),
      ),
      'DebtPayment.delete': checked('DebtPayment', (userId, op) =>
        debts.deleteHistoricalPayment(required(op.entityId), userId),
      ),

      'Budget.create': async (userId, op, sync) =>
        budgets.create(userId, await input(CreateBudgetInput, op.args?.input), {
          id: required(op.entityId),
          clientWrittenAt: sync.clientWrittenAt,
        }),
      'Budget.createFromTemplate': async (userId, op, sync) => {
        const value = await input(BudgetFromTemplateInput, op.args?.input);
        return budgets.createBudgetFromTemplate(
          userId,
          value.templateBudgetId,
          value.year,
          value.month,
          { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
        );
      },
      'Budget.update': checked('Budget', async (userId, op) =>
        budgets.update(
          required(op.entityId),
          userId,
          await input(UpdateBudgetInput, op.args?.input),
        ),
      ),
      'Budget.delete': checked('Budget', (userId, op) =>
        budgets.delete(required(op.entityId), userId),
      ),
      'Goal.create': async (userId, op, sync) =>
        goals.create(userId, await input(CreateGoalInput, op.args?.input), {
          id: required(op.entityId),
          clientWrittenAt: sync.clientWrittenAt,
        }),
      'Goal.update': checked('Goal', async (userId, op) =>
        goals.update(
          required(op.entityId),
          userId,
          await input(UpdateGoalInput, op.args?.input),
        ),
      ),
      'Goal.delete': checked('Goal', (userId, op) =>
        goals.delete(required(op.entityId), userId),
      ),
      'Goal.addContribution': async (userId, op) =>
        goals.addContribution(
          userId,
          await input(CreateGoalContributionInput, op.args?.input),
          {
            contributionId: optionalId(op.args?.contributionId),
          },
        ),
      'TransferSuggestion.resolve': async (userId, op) =>
        suggestions.resolve(
          userId,
          required(op.entityId),
          await input(ResolveTransferSuggestionInput, op.args?.input),
        ),
      'Category.hide': (userId, op) =>
        categories.hide(userId, required(op.entityId)),
      'Category.show': (userId, op) =>
        categories.show(userId, required(op.entityId)),
      'Contact.create': async (userId, op) =>
        contacts.create(
          userId,
          (await input(CreateContactInput, op.args?.input)).name,
          {
            id: required(op.entityId),
          },
        ),
      'MerchantAlias.create': async (userId, op, sync) =>
        aliases.create(
          userId,
          await input(MerchantAliasInput, op.args?.input),
          {
            id: required(op.entityId),
            clientWrittenAt: sync.clientWrittenAt,
          },
        ),
      'MerchantAlias.update': checked('MerchantAlias', async (userId, op) =>
        aliases.update(
          userId,
          required(op.entityId),
          await input(MerchantAliasInput, op.args?.input),
        ),
      ),
      'MerchantAlias.delete': checked('MerchantAlias', (userId, op) =>
        aliases.delete(userId, required(op.entityId)),
      ),
      'MerchantRule.delete': checked('MerchantRule', (userId, op) =>
        rules.delete(userId, required(op.entityId)),
      ),
      'GoalContribution.delete': checked('GoalContribution', (userId, op) =>
        goals.removeContribution(required(op.entityId), userId),
      ),
    };
  }

  /**
   * The server's id of the scheduled payment a change is about. The device
   * names payments the server hadn't generated with a virtual id
   * (`v~<expense>~<day>`): it is found (generated first if needed) by its
   * expense and the date the schedule gives it.
   */
  private async occurrenceId(userId: string, op: SyncOp): Promise<string> {
    const args = op.args ?? {};
    const id = String(args.occurrenceId ?? op.entityId ?? '');
    if (!id.startsWith(VIRTUAL_ID)) return id;
    return this.occurrenceByKey(
      userId,
      String(args.recurringExpenseId ?? ''),
      String(args.scheduleDate ?? ''),
    );
  }

  /**
   * A contact the device created offline may have matched one already on
   * the server (same name): its id then is the server's.
   */
  private async contactRef(
    userId: string,
    id: string | null | undefined,
  ): Promise<string | undefined> {
    if (!id) return id ?? undefined;
    const contact = await this.prisma.contact.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (contact) return id;
    const created = await this.prisma.syncOperation.findFirst({
      where: { userId, entity: 'Contact', entityId: id, kind: 'create' },
      select: { result: true },
    });
    const realId = (created?.result as { realId?: unknown } | null)?.realId;
    return typeof realId === 'string' ? realId : id;
  }

  /** An occurrence id inside an input, virtual or not. */
  private occurrenceRef(userId: string, id: string): Promise<string> {
    if (!id.startsWith(VIRTUAL_ID)) return Promise.resolve(id);
    const [expenseId, day] = id.slice(VIRTUAL_ID.length).split('~');
    return this.occurrenceByKey(
      userId,
      expenseId ?? '',
      `${day}T00:00:00.000Z`,
    );
  }

  private async occurrenceByKey(
    userId: string,
    expenseId: string,
    scheduleDate: string,
  ): Promise<string> {
    const date = toDateOnly(new Date(scheduleDate));
    const expense = await this.prisma.recurringExpense.findFirst({
      where: { id: expenseId, userId },
    });
    if (!expense || Number.isNaN(date.getTime())) {
      throw new NotFoundError('Recurring payment not found');
    }
    await this.recurringExpenses.syncOccurrences(expense, date, date);
    const found = await this.prisma.recurringOccurrence.findFirst({
      where: {
        recurringExpenseId: expense.id,
        OR: [
          { originalDueDate: date },
          { dueDate: date, originalDueDate: null },
        ],
      },
      select: { id: true },
    });
    if (!found) throw new NotFoundError('Recurring payment not found');
    return found.id;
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

  private async apply(
    userId: string,
    deviceId: string,
    op: SyncOp,
  ): Promise<SyncOpResult> {
    const done = await this.prisma.syncOperation.findUnique({
      where: { userId_opId: { userId, opId: op.opId } },
    });
    if (done) return done.result as unknown as SyncOpResult;

    const result = await this.run(userId, op);
    // A transient failure is not recorded: the device sends it again.
    if (result.status !== 'RETRY') {
      await this.prisma.syncOperation
        .create({
          data: {
            userId,
            opId: op.opId,
            deviceId,
            kind: op.kind,
            entity: op.entity,
            entityId: op.entityId ?? null,
            clientWrittenAt: op.clientWrittenAt,
            status: result.status,
            result: result as never,
          },
        })
        .catch((error: unknown) =>
          this.logger.warn(`Sync op ${op.opId} not recorded: ${String(error)}`),
        );
    }
    return result;
  }

  private async run(
    userId: string,
    op: SyncOp,
    retried = false,
  ): Promise<SyncOpResult> {
    const handler = this.handlers[`${op.entity}.${op.kind}`];
    if (!handler) {
      return {
        opId: op.opId,
        status: 'REJECTED',
        code: 'UNSUPPORTED',
        message: `${op.entity}.${op.kind} can't sync yet`,
      };
    }
    try {
      const done = await handler(userId, op, {
        expectedVersion: op.baseVersion,
        clientWrittenAt: op.clientWrittenAt,
      });
      // A create that found the row already there (a contact with that
      // name): later changes naming the device's id get this one.
      const realId = (done as { id?: unknown } | null)?.id;
      if (
        op.kind === 'create' &&
        typeof realId === 'string' &&
        op.entityId &&
        realId !== op.entityId
      ) {
        return { opId: op.opId, status: 'APPLIED', realId };
      }
      return { opId: op.opId, status: 'APPLIED' };
    } catch (error) {
      const code =
        error instanceof GraphQLError
          ? String(error.extensions.code ?? '')
          : '';
      if (code === ErrorCode.STALE_VERSION && op.entityId && !retried) {
        const server = await this.changes.row(userId, op.entity, op.entityId);
        if (!server) return this.conflict(op, null);
        // Only what the user edits counts: a moved balance or a new
        // suggestion isn't a reason to ask.
        const changed = op.baseValues
          ? changedUserFields(op.entity, op.baseValues, server.data)
          : ['?'];
        if (changed.length === 0) {
          return this.run(userId, { ...op, baseVersion: server.version }, true);
        }
        return this.conflict(op, server);
      }
      if (
        code === ErrorCode.DELETED ||
        (code === ErrorCode.NOT_FOUND && op.kind !== 'create' && op.entityId)
      ) {
        const server = op.entityId
          ? await this.changes.row(userId, op.entity, op.entityId)
          : null;
        if (!server && op.kind === 'delete')
          return { opId: op.opId, status: 'APPLIED' };
        if (!server) return this.conflict(op, null);
      }
      if (REJECT_CODES.has(code)) {
        return {
          opId: op.opId,
          status: 'REJECTED',
          code,
          message: error instanceof Error ? error.message : null,
        };
      }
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

  private conflict(op: SyncOp, server: SyncRowOut | null): SyncOpResult {
    return {
      opId: op.opId,
      status: 'CONFLICT',
      serverRow: server,
      deleted: server === null,
    };
  }
}

/** Validates a change's input like the GraphQL mutation would. */
async function input<T extends object>(
  type: ClassConstructor<T>,
  value: unknown,
): Promise<T> {
  const instance = plainToInstance(type, value ?? {});
  let errors = await validate(instance, { whitelist: true });
  // Dates arrive as JSON strings; where the input wants a Date (the
  // DateTime scalar's job online), make it one and check again.
  const dates = errors.filter(
    (e) =>
      e.constraints?.isDate &&
      typeof (instance as Record<string, unknown>)[e.property] === 'string',
  );
  if (dates.length > 0) {
    for (const e of dates) {
      const record = instance as Record<string, unknown>;
      record[e.property] = new Date(String(record[e.property]));
    }
    errors = await validate(instance, { whitelist: true });
  }
  if (errors.length > 0) {
    throw new GraphQLError('Invalid change', {
      extensions: {
        code: ErrorCode.VALIDATION_ERROR,
        details: errors.map((e) => e.property),
      },
    });
  }
  return instance;
}

function required(id: string | null | undefined): string {
  if (!id) {
    throw new GraphQLError('The change has no id', {
      extensions: { code: ErrorCode.VALIDATION_ERROR },
    });
  }
  return id;
}

function optionalId(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
