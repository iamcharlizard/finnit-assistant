import { Injectable, Logger } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { GraphQLError } from 'graphql';
import { changedUserFields } from '@finnit/rules/sync-fields';

import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import type { SyncWrite } from '../../common/sync/versioning';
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
import { TransactionAliasInput } from '../categorization/dto/merchant-alias.dto';
import { DuplicatesService } from '../duplicates/duplicates.service';
import {
  CreateTransactionInput,
  UpdateTransactionInput,
} from '../transactions/dto/transaction.dto';
import { TransactionsService } from '../transactions/transactions.service';
import { CreateTransferInput } from '../transfers/dto/transfer.dto';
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
  ) {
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
          throw new GraphQLError('Only an expense or an income can be restored', {
            extensions: { code: ErrorCode.VALIDATION_ERROR },
          });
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
          await transactions.update(created.id, userId, await input(UpdateTransactionInput, { notes: row.notes }));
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
    };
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
      await handler(userId, op, {
        expectedVersion: op.baseVersion,
        clientWrittenAt: op.clientWrittenAt,
      });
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
  const errors = await validate(instance, { whitelist: true });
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
