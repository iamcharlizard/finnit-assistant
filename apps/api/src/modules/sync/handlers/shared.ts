import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate, type ValidationError as FieldError } from 'class-validator';
import { GraphQLError } from 'graphql';

import {
  ErrorCode,
  ValidationError,
} from '../../../common/exceptions/graphql-error.exception';
import {
  versionedCall,
  type SyncedTable,
  type SyncWrite,
} from '../../../common/sync/versioning';
import type { PrismaService } from '../../../services/prisma.service';
import type { AccountsService } from '../../accounts/accounts.service';
import type { BudgetsService } from '../../budgets/budgets.service';
import type { CategoriesService } from '../../categories/categories.service';
import type { MerchantAliasesService } from '../../categorization/merchant-aliases.service';
import type { MerchantRulesService } from '../../categorization/merchant-rules.service';
import type { ContactsService } from '../../contacts/contacts.service';
import type { CardInstallmentsService } from '../../debts/card-installments.service';
import type { ChargeScheduleService } from '../../debts/charge-schedule.service';
import type { DebtsService } from '../../debts/debts.service';
import type { LenderPaymentsService } from '../../debts/lender-payments.service';
import type { InstallmentsReversalService } from '../../debts/installments-reversal.service';
import type { LoansService } from '../../debts/loans.service';
import type { DuplicatesService } from '../../duplicates/duplicates.service';
import type { GoalsService } from '../../goals/goals.service';
import type { RecurringMatchesService } from '../../recurring-expenses/recurring-matches.service';
import type { RecurringExpensesService } from '../../recurring-expenses/recurring-expenses.service';
import type { TransactionsService } from '../../transactions/transactions.service';
import type { TransferSuggestionsService } from '../../transfers/transfer-suggestions.service';
import type { TransfersService } from '../../transfers/transfers.service';
import { VIRTUAL_ID, type SyncOp } from '../sync-op';

/** A row as the device has it (column names, JSON values). */
export type Row = Record<string, unknown>;
/** Rows a restore needs besides the restored one. */
export interface Related {
  from?: Row;
  to?: Row;
  caps?: Row[];
  charges?: Row[];
  /** A purchase's installments (the ones the user changed come back as they were). */
  installments?: Row[];
}

export type Handler = (
  userId: string,
  op: SyncOp,
  sync: SyncWrite,
) => Promise<unknown>;

export type Handlers = Record<string, Handler>;

/** The services the handlers apply changes through (the push service's own). */
export interface HandlerDeps {
  prisma: PrismaService;
  transactions: TransactionsService;
  transfers: TransfersService;
  accounts: AccountsService;
  categories: CategoriesService;
  duplicates: DuplicatesService;
  recurring: RecurringExpensesService;
  debts: DebtsService;
  loans: LoansService;
  cardInstallments: CardInstallmentsService;
  chargeSchedule: ChargeScheduleService;
  budgets: BudgetsService;
  goals: GoalsService;
  aliases: MerchantAliasesService;
  rules: MerchantRulesService;
  contacts: ContactsService;
  suggestions: TransferSuggestionsService;
  recurringMatches: RecurringMatchesService;
  lenderPayments: LenderPaymentsService;
  reversals: InstallmentsReversalService;
}

/**
 * An edit or delete of a row the device saw at some version: the check
 * and the service's writes run in one database transaction.
 */
export const checkedBy =
  (prisma: PrismaService) =>
  (table: SyncedTable, write: Handler): Handler =>
  async (userId, op, sync) => {
    if (!op.entityId || op.entityId.startsWith(VIRTUAL_ID)) {
      return write(userId, op, sync);
    }
    return versionedCall(
      prisma,
      table,
      op.entityId,
      userId,
      sync.expectedVersion,
      () => write(userId, op, sync),
    );
  };

/**
 * Deleted on another device, kept by the user here ("Restaurar"): the
 * row comes back as a new one built from what the device had, with the
 * id the device chose (`newId`), so a resend doesn't make it twice.
 * `related` carries the rows it needs (a transfer's sides, a budget's
 * caps, a loan's charges).
 */
export const restore =
  (
    build: (
      row: Row,
      related: Related,
      userId: string,
      newId: string,
      sync: SyncWrite,
    ) => Promise<unknown>,
  ): Handler =>
  async (userId, op, sync) => {
    const row = (op.args?.row ?? null) as Row | null;
    if (!row) throw new ValidationError('Nothing to restore');
    return build(
      row,
      op.args?.related ?? {},
      userId,
      required(optionalId(op.args?.newId)),
      sync,
    );
  };

/** Validates a change's input like the GraphQL mutation would. */
export async function input<T extends object>(
  type: ClassConstructor<T>,
  value: unknown,
): Promise<T> {
  const instance = plainToInstance(type, value ?? {});
  let errors = await validate(instance, { whitelist: true });
  // Dates arrive as JSON strings; where the input wants a Date (the
  // DateTime scalar's job online), make it one, nested inputs too, and
  // check again.
  if (fixDates(instance as Record<string, unknown>, errors)) {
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

/** Turns the date strings validation refused into Dates; true when it changed any. */
function fixDates(
  target: Record<string, unknown>,
  errors: FieldError[],
): boolean {
  let changed = false;
  for (const e of errors) {
    const value = target[e.property];
    if (e.constraints?.isDate && typeof value === 'string') {
      target[e.property] = new Date(value);
      changed = true;
    }
    if (e.children?.length && value && typeof value === 'object') {
      changed =
        fixDates(value as Record<string, unknown>, e.children) || changed;
    }
  }
  return changed;
}

/** A date from a change, or VALIDATION_ERROR (never an Invalid Date reaching the database). */
export function validDate(value: unknown): Date {
  const date = new Date(String(value));
  if (value === null || value === undefined || Number.isNaN(date.getTime())) {
    throw new ValidationError('Invalid date');
  }
  return date;
}

/** A JSON value as text: strings as they are, dates as ISO, the rest by String. */
export function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return value.toString();
  }
  return JSON.stringify(value) ?? '';
}

export function required(id: string | null | undefined): string {
  if (!id) {
    throw new GraphQLError('The change has no id', {
      extensions: { code: ErrorCode.VALIDATION_ERROR },
    });
  }
  return id;
}

export function optionalId(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
