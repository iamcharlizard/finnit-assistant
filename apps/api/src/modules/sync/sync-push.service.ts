import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@finnit/database';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate, type ValidationError as FieldError } from 'class-validator';
import { GraphQLError } from 'graphql';
import { changedUserFields } from '@finnit/rules/sync-fields';

import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  isSyncedTable,
  rowVersion,
  versionedCall,
  type SyncedTable,
  type SyncWrite,
} from '../../common/sync/versioning';
import { PrismaService } from '../../services/prisma.service';
import { AccountsService } from '../accounts/accounts.service';
import {
  CreateAccountInput,
  CreditCardTermsInput,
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
import { ChargeScheduleService } from '../debts/charge-schedule.service';
import { DebtsService } from '../debts/debts.service';
import {
  AddDebtChargeInput,
  CreateDebtInput,
  CreateDebtPaymentInput,
  RecordDebtPaymentInput,
  SettleChargeInstallmentsInput,
  UpdateCardInstallmentInput,
  UpdateChargeInstallmentInput,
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
import { RecurringMatchesService } from '../recurring-expenses/recurring-matches.service';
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
  /** APPLIED: the server's id of the row, when it isn't the device's (an existing contact, a restored row). */
  realId?: string | null;
  /** APPLIED: the row's version after the change. */
  version?: number | null;
  /** APPLIED: the version the device made it on (recorded to recognize its own later edits). */
  baseVersion?: number | null;
}

/** Ops whose handler may answer with a row other than the device's id. */
const MAY_MAP_ID = new Set(['Contact.create']);

/** A claimed op older than this was cut short (the API restarted): it runs again. */
const STALE_CLAIM_MS = 2 * 60_000;

/** A row as the device has it (column names, JSON values). */
type Row = Record<string, unknown>;
/** Rows a restore needs besides the restored one. */
interface Related {
  from?: Row;
  to?: Row;
  caps?: Row[];
  charges?: Row[];
  /** A purchase's installments (the ones the user changed come back as they were). */
  installments?: Row[];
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
    chargeSchedule: ChargeScheduleService,
    budgets: BudgetsService,
    goals: GoalsService,
    aliases: MerchantAliasesService,
    rules: MerchantRulesService,
    contacts: ContactsService,
    suggestions: TransferSuggestionsService,
    recurringMatches: RecurringMatchesService,
  ) {
    const recurring = this.recurringExpenses;
    /**
     * An edit or delete of a row the device saw at some version: the check
     * and the service's writes run in one database transaction.
     */
    const checked =
      (table: SyncedTable, write: Handler): Handler =>
      async (userId, op, sync) => {
        if (!op.entityId || op.entityId.startsWith(VIRTUAL_ID)) {
          return write(userId, op, sync);
        }
        return versionedCall(
          this.prisma,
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
    const restore =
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
    const restored: Record<string, Handler> = {
      'Transaction.restore': restore(
        async (row, _related, userId, newId, sync) => {
          if (row.type !== 'expense' && row.type !== 'income') {
            throw new ValidationError(
              'Only an expense or an income comes back on its own; restore its transfer instead',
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
            { id: newId, clientWrittenAt: sync.clientWrittenAt },
          );
          if (typeof row.notes === 'string' && row.notes) {
            await transactions.update(
              created.id,
              userId,
              await input(UpdateTransactionInput, { notes: row.notes }),
            );
          }
          if (typeof row.aliasName === 'string' && row.aliasName) {
            await transactions.setAlias(
              created.id,
              userId,
              await input(TransactionAliasInput, {
                displayName: row.aliasName,
              }),
            );
          }
          return created;
        },
      ),
      'Transfer.restore': restore(async (row, related, userId, newId, sync) => {
        const from = related.from;
        const to = related.to;
        if (!from || !to)
          throw new ValidationError(
            "The transfer's sides aren't on this device",
          );
        return transfers.create(
          userId,
          await input(CreateTransferInput, {
            fromAccountId: from.accountId,
            toAccountId: to.accountId,
            amount: Number(row.amount ?? from.amount),
            description: from.description ?? undefined,
            txnDate: String(from.txnDate),
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        );
      }),
      'Account.restore': restore(async (row, _related, userId, newId, sync) =>
        accounts.create(
          userId,
          await input(CreateAccountInput, {
            type: row.type,
            name: row.name,
            currency: row.currency,
            initialBalance: Number(row.balanceCurrent ?? 0),
            ...(row.metadata && typeof row.metadata === 'object'
              ? { metadata: row.metadata }
              : {}),
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        ),
      ),
      'Category.restore': restore(async (row, _related, userId, newId, sync) =>
        categories.create(
          userId,
          await input(CreateCategoryInput, {
            parentId: row.parentId ?? undefined,
            name: row.name,
            kind: row.kind ?? undefined,
            icon: row.icon ?? null,
            color: row.color ?? null,
            sortOrder: row.sortOrder ?? undefined,
            excludeFromTotals: Boolean(row.excludeFromTotals),
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        ),
      ),
      'RecurringExpense.restore': restore(
        async (row, _related, userId, newId, sync) => {
          if (row.debtId)
            throw new ValidationError(
              "A loan's payments come back with the loan",
            );
          return recurring.create(
            userId,
            await input(CreateRecurringExpenseInput, {
              name: row.name,
              kind: row.kind,
              trackingMode: row.trackingMode,
              frequency: row.frequency,
              interval: row.interval ?? undefined,
              startDate: text(row.startDate),
              endDate: row.endDate ? text(row.endDate) : undefined,
              amount: Number(row.amount),
              isVariableAmount: Boolean(row.isVariableAmount),
              currency: row.currency ?? undefined,
              accountId: row.accountId ?? undefined,
              categoryId: row.categoryId ?? undefined,
              merchantPattern: row.merchantPattern ?? undefined,
              notes: row.notes ?? undefined,
            }),
            { id: newId, clientWrittenAt: sync.clientWrittenAt },
          );
        },
      ),
      'Debt.restore': restore(async (row, related, userId, newId, sync) => {
        const charges = related.charges ?? [];
        const principal =
          Number(row.principal ?? 0) ||
          charges.reduce((sum, c) => sum + Number(c.principal ?? 0), 0);
        const common = {
          name: row.name,
          description: row.description ?? undefined,
          kind: row.kind,
          principal,
          interestRateAnnual:
            row.interestRateAnnual === null ||
            row.interestRateAnnual === undefined
              ? undefined
              : Number(row.interestRateAnnual),
          startDate: row.startDate ? text(row.startDate) : undefined,
          lenderName: row.lenderName ?? undefined,
          lenderContactId: row.lenderContactId ?? undefined,
          linkedAccountId: row.linkedAccountId ?? undefined,
        };
        const ids = { id: newId, clientWrittenAt: sync.clientWrittenAt };
        if (!row.loanType) {
          return debts.create(
            userId,
            await input(CreateDebtInput, {
              ...common,
              minPaymentAmount:
                row.minPaymentAmount === null ||
                row.minPaymentAmount === undefined
                  ? undefined
                  : Number(row.minPaymentAmount),
              dueDate: row.dueDate ? text(row.dueDate) : undefined,
            }),
            ids,
          );
        }
        // A loan comes back with its terms; its payments and charges don't.
        const first = charges[0];
        return loans.create(
          userId,
          await input(CreateDebtInput, {
            ...common,
            loanType: row.loanType,
            paymentFrequency: row.paymentFrequency ?? undefined,
            installmentsTotal: row.installmentsTotal ?? undefined,
            installmentAmount:
              row.installmentAmount === null ||
              row.installmentAmount === undefined
                ? undefined
                : Number(row.installmentAmount),
            totalToRepay:
              row.totalToRepay === null || row.totalToRepay === undefined
                ? undefined
                : Number(row.totalToRepay),
            interestMode: row.interestMode ?? undefined,
            includesVat: Boolean(row.includesVat),
            openingFee:
              row.openingFee === null || row.openingFee === undefined
                ? undefined
                : Number(row.openingFee),
            periodicFee:
              row.periodicFee === null || row.periodicFee === undefined
                ? undefined
                : Number(row.periodicFee),
            firstPaymentDate: first?.firstPaymentDate
              ? text(first.firstPaymentDate)
              : undefined,
            lendingMethod: row.lendingMethod ?? undefined,
            destination: 'purchase',
          }),
          undefined,
          ids,
        );
      }),
      'DebtCharge.restore': restore(async (row, related, userId, newId) => {
        const restoredCharge = await loans.addCharge(
          userId,
          await input(AddDebtChargeInput, {
            debtId: row.debtId,
            date: String(row.date),
            description: row.description ?? undefined,
            principal: Number(row.principal),
            installments: row.installments ?? undefined,
            interestMode: row.interestMode ?? undefined,
            interestRateAnnual:
              row.interestRateAnnual === null ||
              row.interestRateAnnual === undefined
                ? undefined
                : Number(row.interestRateAnnual),
            includesVat: Boolean(row.includesVat),
            totalToRepay:
              row.totalToRepay === null || row.totalToRepay === undefined
                ? undefined
                : Number(row.totalToRepay),
            firstPaymentDate: row.firstPaymentDate
              ? text(row.firstPaymentDate)
              : undefined,
            destination: 'purchase',
          }),
          { chargeId: newId },
        );
        // The installments the user had changed come back as they were.
        for (const installment of related.installments ?? []) {
          if (!installment.editedAt) continue;
          try {
            await chargeSchedule.updateInstallment(
              userId,
              await input(UpdateChargeInstallmentInput, {
                id: `${newId}#${String(installment.number)}`,
                dueDate: text(installment.dueDate),
                amount: Number(installment.amount),
              }),
            );
          } catch {
            // A date that no longer fits (or is paid): it keeps the new one.
          }
        }
        return restoredCharge;
      }),
      'DebtPayment.restore': restore(async (row, _related, userId, newId) => {
        if (!row.isHistorical)
          throw new ValidationError(
            'A payment made with a movement comes back with that movement',
          );
        return debts.createPayment(
          userId,
          await input(CreateDebtPaymentInput, {
            debtId: row.debtId,
            isHistorical: true,
            amount: Number(row.amount),
            date: String(row.date),
          }),
          { paymentId: newId },
        );
      }),
      'Budget.restore': restore(async (row, related, userId, newId, sync) =>
        budgets.create(
          userId,
          await input(CreateBudgetInput, {
            year: Number(row.year),
            month: Number(row.month),
            currency: row.currency,
            amountTotal:
              row.amountTotal === null || row.amountTotal === undefined
                ? undefined
                : Number(row.amountTotal),
            categories: (related.caps ?? []).map((c) => ({
              categoryId: c.categoryId,
              capAmount: Number(c.capAmount),
            })),
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        ),
      ),
      'Goal.restore': restore(async (row, _related, userId, newId, sync) => {
        // Restored already (a resend): its saved amount came back then.
        const existing = await this.prisma.goal.findFirst({
          where: { id: newId, userId },
          select: { id: true },
        });
        if (existing) return existing;
        const goal = await goals.create(
          userId,
          await input(CreateGoalInput, {
            name: row.name,
            targetAmount: Number(row.targetAmount),
            dueDate: row.dueDate ? text(row.dueDate) : undefined,
            currency: row.currency,
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        );
        // What it had saved comes back as one contribution.
        const saved = Number(row.currentAmount ?? 0);
        // A reached goal comes back reached (a contribution may reach the target).
        if (saved > 0) {
          await goals.addContribution(
            userId,
            await input(CreateGoalContributionInput, {
              goalId: goal.id,
              amount: saved,
              date: new Date().toISOString(),
            }),
          );
        }
        return goal;
      }),
      'GoalContribution.restore': restore(
        async (row, _related, userId, newId) =>
          goals.addContribution(
            userId,
            await input(CreateGoalContributionInput, {
              goalId: row.goalId,
              transactionId: row.transactionId ?? undefined,
              amount: Number(row.amount),
              date: String(row.date),
            }),
            { contributionId: newId },
          ),
      ),
      'Contact.restore': restore(async (row, _related, userId, newId, sync) =>
        contacts.create(userId, String(row.name), {
          id: newId,
          clientWrittenAt: sync.clientWrittenAt,
        }),
      ),
      'MerchantAlias.restore': restore(
        async (row, _related, userId, newId, sync) => {
          if (typeof row.pattern !== 'string' || !row.pattern) {
            throw new ValidationError(
              "A private rule's text isn't on this device: create it again",
            );
          }
          return aliases.create(
            userId,
            await input(MerchantAliasInput, {
              matchType: row.matchType,
              pattern: row.pattern,
              displayName: row.displayName,
              categoryId: row.categoryId ?? null,
              isPrivate: Boolean(row.isPrivate),
              priority: Number(row.priority ?? 0),
              active: row.active === undefined ? true : Boolean(row.active),
              transferAccountId: row.transferAccountId ?? null,
              direction: row.direction ?? null,
            }),
            { id: newId, clientWrittenAt: sync.clientWrittenAt },
          );
        },
      ),
    };
    this.handlers = {
      ...restored,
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
      'Transaction.setAlias': checked('Transaction', async (userId, op) =>
        transactions.setAlias(
          required(op.entityId),
          userId,
          await input(TransactionAliasInput, op.args?.input),
        ),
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
      'CreditCardTerms.set': checked('CreditCardTerms', async (userId, op) =>
        accounts.setCreditCardTerms(
          required(op.entityId),
          userId,
          await input(CreditCardTermsInput, op.args?.input),
        ),
      ),
      'CreditCardTerms.remove': checked('CreditCardTerms', (userId, op) =>
        accounts.removeCreditCardTerms(required(op.entityId), userId),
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
      // Answered meanwhile (another device, or the payment got paid): done.
      'RecurringMatchSuggestion.accept': checked(
        'RecurringMatchSuggestion',
        async (userId, op) => {
          const id = required(op.entityId);
          if (!(await this.pendingMatch(userId, id))) return true;
          return recurringMatches.accept(userId, id);
        },
      ),
      'RecurringMatchSuggestion.dismiss': checked(
        'RecurringMatchSuggestion',
        async (userId, op) => {
          const id = required(op.entityId);
          if (!(await this.pendingMatch(userId, id))) return true;
          return recurringMatches.dismiss(userId, id);
        },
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
            validDate(op.args?.dueDate),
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
          { chargeId: optionalId(op.args?.chargeId) },
        ),
      'DebtCharge.update': checked('DebtCharge', async (userId, op) =>
        loans.updateCharge(
          userId,
          required(op.entityId),
          await input(UpdateDebtChargeInput, op.args?.input),
        ),
      ),
      'DebtCharge.settle': checked('DebtCharge', async (userId, op) =>
        chargeSchedule.settle(
          userId,
          await input(SettleChargeInstallmentsInput, {
            ...((op.args?.input as object | undefined) ?? {}),
            chargeId: required(op.entityId),
          }),
        ),
      ),
      'DebtChargeInstallment.update': checked(
        'DebtChargeInstallment',
        async (userId, op) =>
          chargeSchedule.updateInstallment(
            userId,
            await input(UpdateChargeInstallmentInput, {
              ...((op.args?.input as object | undefined) ?? {}),
              id: required(op.entityId),
            }),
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
      'TransferSuggestion.resolve': async (userId, op) => {
        const id = required(op.entityId);
        // Reviewed meanwhile (another device): the device wanted it reviewed too.
        const current = await this.prisma.transferSuggestion.findFirst({
          where: { id, userId },
          select: { status: true },
        });
        if (current && current.status !== 'pending') return true;
        return suggestions.resolve(
          userId,
          id,
          await input(ResolveTransferSuggestionInput, op.args?.input),
        );
      },
      'Category.hide': (userId, op) =>
        categories.hide(userId, required(op.entityId)),
      'Category.show': (userId, op) =>
        categories.show(userId, required(op.entityId)),
      'Contact.create': async (userId, op, sync) =>
        contacts.create(
          userId,
          (await input(CreateContactInput, op.args?.input)).name,
          {
            id: required(op.entityId),
            clientWrittenAt: sync.clientWrittenAt,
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
  /** Whether a doubtful recurring match still waits for an answer. */
  private async pendingMatch(userId: string, id: string): Promise<boolean> {
    const match = await this.prisma.recurringMatchSuggestion.findFirst({
      where: { id, userId },
      select: { status: true },
    });
    return match?.status === 'pending';
  }

  private async occurrenceId(userId: string, op: SyncOp): Promise<string> {
    const args = op.args ?? {};
    const id = text(args.occurrenceId ?? op.entityId ?? '');
    // A virtual id names its expense and day itself: those win over args.
    return this.occurrenceRef(userId, id);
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
    const claim = {
      userId,
      opId: op.opId,
      deviceId,
      kind: op.kind,
      entity: op.entity,
      entityId: op.entityId ?? null,
      clientWrittenAt: op.clientWrittenAt,
    };
    try {
      await this.prisma.syncOperation.create({
        data: { ...claim, status: 'PENDING', result: {} as never },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const done = await this.prisma.syncOperation.findUnique({
        where: { userId_opId: { userId, opId: op.opId } },
      });
      if (done && done.status !== 'PENDING') {
        return done.result as unknown as SyncOpResult;
      }
      const age = done ? Date.now() - done.receivedAt.getTime() : 0;
      if (age < STALE_CLAIM_MS) {
        return {
          opId: op.opId,
          status: 'RETRY',
          message: 'Already being applied',
        };
      }
      // Cut short (the API restarted mid-change): it runs again.
      await this.prisma.syncOperation.update({
        where: { userId_opId: { userId, opId: op.opId } },
        data: { receivedAt: new Date() },
      });
    }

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
      await this.prisma.syncOperation
        .delete({ where: { userId_opId: { userId, opId: op.opId } } })
        .catch(() => undefined);
      return result;
    }
    await this.prisma.syncOperation
      .update({
        where: { userId_opId: { userId, opId: op.opId } },
        data: { status: result.status, result: result as never },
      })
      .catch((error: unknown) =>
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
        if (await this.onlyMine(userId, deviceId, op, server.version)) {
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
      const prismaCode = knownPrismaCode(error);
      if (prismaCode) {
        return {
          opId: op.opId,
          status: 'REJECTED',
          code: prismaCode,
          message:
            error instanceof Error
              ? (error.message.split('\n').pop() ?? null)
              : null,
        };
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

  /**
   * Whether the row is at the version this device's last applied change to
   * it left: nobody else wrote it since, so a later edit made on the same
   * base is this device's next step, not a conflict.
   */
  private async onlyMine(
    userId: string,
    deviceId: string,
    op: SyncOp,
    serverVersion: number,
  ): Promise<boolean> {
    if (!op.entityId) return false;
    const last = await this.prisma.syncOperation.findFirst({
      where: {
        userId,
        entity: op.entity,
        entityId: op.entityId,
        status: 'APPLIED',
      },
      orderBy: { receivedAt: 'desc' },
      select: { deviceId: true, result: true },
    });
    const result = last?.result as SyncOpResult | null | undefined;
    return (
      last?.deviceId === deviceId &&
      result?.version === serverVersion &&
      (result.baseVersion ?? null) === (op.baseVersion ?? null)
    );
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
function validDate(value: unknown): Date {
  const date = new Date(String(value));
  if (value === null || value === undefined || Number.isNaN(date.getTime())) {
    throw new ValidationError('Invalid date');
  }
  return date;
}

/** A JSON value as text: strings as they are, dates as ISO, the rest by String. */
function text(value: unknown): string {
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

function errorCode(error: unknown): string {
  return error instanceof GraphQLError ? text(error.extensions.code ?? '') : '';
}

const isCreate = (kind: string) =>
  kind === 'create' ||
  kind === 'restore' ||
  kind.startsWith('add') ||
  kind === 'recordPayment' ||
  kind === 'createPayment';

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** The duplicate is a row's primary key (the device's id), not another unique rule. */
function primaryKeyViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const fields = Array.isArray(target)
    ? target.map((field) => text(field))
    : [text(target ?? '')];
  return (
    fields.length === 1 && (fields[0] === 'id' || fields[0].endsWith('_pkey'))
  );
}

/** Database refusals that won't change by retrying: a duplicate, a missing row it needs. */
function knownPrismaCode(error: unknown): string | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === 'P2002') return ErrorCode.CONFLICT;
  if (error.code === 'P2003' || error.code === 'P2025')
    return ErrorCode.NOT_FOUND;
  return null;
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
