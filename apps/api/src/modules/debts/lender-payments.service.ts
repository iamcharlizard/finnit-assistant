import { Injectable } from '@nestjs/common';
import {
  DebtKind,
  DebtStatus,
  LoanType,
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  TransactionType,
} from '@finnit/database';
import {
  allocateToItems,
  lenderItemsOf,
  sortPayable,
  type LenderLoanItems,
} from '@finnit/rules/lender-payment';
import { PrismaService } from '../../services/prisma.service';
import {
  DebtOverpaymentError,
  LenderPaymentSplitError,
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { claimClientId, withClientId } from '../../common/sync/versioning';
import { localToday } from '../../common/utils/local-date.util';
import { TransactionsService } from '../transactions/transactions.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { toDateOnly } from '../recurring-expenses/schedule.util';
import {
  debtPaymentCategoryKey,
  defaultCategoryId,
} from '../auth/default-categories';
import { balanceOf, syncDebtStatus } from './debt-ledger';
import {
  LenderItemKind,
  LenderPaymentItems,
  LenderPaymentResult,
  RecordLenderPaymentInput,
} from './dto/debt.dto';

type Tx = Prisma.TransactionClient;

/** Payments may add up to at most what is owed (one cent of slack). */
const CENT = 0.01;
const cents = (n: number) => Math.round(n * 100) / 100;

const LOAN_INCLUDE = {
  payments: { select: { amount: true } },
  charges: {
    include: { schedule: { orderBy: { number: 'asc' } } },
  },
  recurringExpense: { select: { id: true, categoryId: true } },
  lenderContact: { select: { id: true, name: true } },
} satisfies Prisma.DebtInclude;

type LoanRow = Prisma.DebtGetPayload<{ include: typeof LOAN_INCLUDE }>;

/** Who is paid: a contact (all their personal loans) or one loan. */
export interface LenderTarget {
  contactId?: string | null;
  debtId?: string | null;
}

/** Ids a device chose (offline): the movement and each loan's payment. */
export interface LenderPaymentIds {
  transactionId?: string;
  /** debtId → DebtPayment id. */
  paymentIds?: Record<string, string>;
  clientWrittenAt?: Date;
}

/**
 * One payment to a person: everything owed on their personal loans (by
 * contact; a loan whose lender is only a name, by itself) as items, and a
 * payment split over the items the user chose (`allocateToItems`): one
 * expense movement, one DebtPayment per loan it reaches.
 */
@Injectable()
export class LenderPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  /** The lender's loans still owed, with what is open on each. */
  async items(
    userId: string,
    target: LenderTarget,
  ): Promise<LenderPaymentItems> {
    const loans = await this.loans(this.prisma, userId, target);
    return this.view(target, loans, await this.itemsOf(this.prisma, loans));
  }

  /**
   * Records the payment. `fill` (recordDebtPayment of older clients):
   * what is left after the chosen items goes oldest first instead of to a
   * receiver.
   */
  async record(
    userId: string,
    input: RecordLenderPaymentInput,
    ids: LenderPaymentIds = {},
    options: { fill?: boolean; preferDates?: number[] } = {},
  ): Promise<LenderPaymentResult> {
    if (!(input.amount > 0)) {
      throw new ValidationError('The payment must be greater than 0');
    }
    // A retried push: the movement (and its payments) were already made.
    if (
      (await claimClientId(
        this.prisma,
        'Transaction',
        ids.transactionId,
        userId,
      )) === 'exists'
    ) {
      const made = await this.prisma.debtPayment.findMany({
        where: { transactionId: ids.transactionId, debt: { userId } },
        select: { debtId: true },
      });
      return {
        transactionId: ids.transactionId!,
        debtIds: made.map((p) => p.debtId),
      };
    }
    const loans = await this.loans(this.prisma, userId, input);
    const owed = cents(loans.reduce((sum, loan) => sum + balanceOf(loan), 0));
    if (input.amount > owed + CENT) {
      throw new DebtOverpaymentError(
        `Payment amount (${input.amount}) exceeds what is owed (${owed})`,
      );
    }
    const account = await this.prisma.account.findFirst({
      where: { id: input.accountId, userId },
      select: { currency: true },
    });
    if (!account) throw new NotFoundError('Account not found');

    const split = this.split(
      await this.itemsOf(this.prisma, loans),
      input,
      options,
    );
    const touched = loans.filter((loan) =>
      split.byDebt.some((part) => part.debtId === loan.id),
    );
    const lender = this.lenderName(loans);
    const date = toDateOnly(new Date(input.date));
    const categoryId =
      input.categoryId ??
      touched.find((loan) => loan.recurringExpense?.categoryId)
        ?.recurringExpense?.categoryId ??
      (await defaultCategoryId(this.prisma, debtPaymentCategoryKey('loan')));

    const created = await this.transactions.create(
      userId,
      {
        accountId: input.accountId,
        categoryId: categoryId ?? undefined,
        type: TransactionType.expense,
        amount: input.amount,
        currency: account.currency,
        txnDate: date,
        description: touched.length === 1 ? touched[0].name : lender,
        merchantName: lender,
      },
      {
        id: ids.transactionId,
        clientWrittenAt: ids.clientWrittenAt,
        within: async (tx, movement) => {
          for (const part of split.byDebt) {
            const payment = await tx.debtPayment.create({
              data: {
                ...withClientId(ids.paymentIds?.[part.debtId]),
                debtId: part.debtId,
                transactionId: movement.id,
                amount: part.amount,
                date,
              },
            });
            for (const a of split.allocations.filter(
              (a) => a.debtId === part.debtId,
            )) {
              await this.allocate(tx, payment.id, a, split.kinds.get(a.id)!);
            }
          }
          for (const part of split.byDebt) {
            // Installments' paid amounts, scheduled payments and status.
            await syncDebtStatus(tx, part.debtId);
            await this.recurring.resyncLoanOccurrences(tx, part.debtId);
          }
        },
      },
    );
    return {
      transactionId: created.id,
      debtIds: split.byDebt.map((part) => part.debtId),
    };
  }

  /** The personal loans paid: the contact's still owed, or the one loan. */
  private async loans(
    db: Tx | PrismaService,
    userId: string,
    target: LenderTarget,
  ): Promise<LoanRow[]> {
    if (Boolean(target.contactId) === Boolean(target.debtId)) {
      throw new ValidationError(
        'Give the lender (contactId) or the loan (debtId)',
      );
    }
    if (target.contactId) {
      const contact = await db.contact.findFirst({
        where: { id: target.contactId, userId },
        select: { id: true },
      });
      if (!contact) throw new NotFoundError('Contact not found');
      const loans = await db.debt.findMany({
        where: {
          userId,
          kind: DebtKind.loan,
          loanType: LoanType.personal,
          lenderContactId: target.contactId,
          status: DebtStatus.active,
        },
        include: LOAN_INCLUDE,
        orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      });
      return loans.filter((loan) => balanceOf(loan) > 0);
    }
    const loan = await db.debt.findFirst({
      where: { id: target.debtId!, userId },
      include: LOAN_INCLUDE,
    });
    if (!loan) throw new NotFoundError('Debt not found');
    if (loan.loanType !== LoanType.personal) {
      throw new ValidationError('Only personal loans are paid to their lender');
    }
    return balanceOf(loan) > 0 ? [loan] : [];
  }

  /** Their open items (`lenderItemsOf`). */
  private async itemsOf(
    db: Tx | PrismaService,
    loans: LoanRow[],
  ): Promise<LenderLoanItems[]> {
    const expenseIds = loans.flatMap((loan) =>
      loan.recurringExpense ? [loan.recurringExpense.id] : [],
    );
    const occurrences = expenseIds.length
      ? await db.recurringOccurrence.findMany({
          where: {
            recurringExpenseId: { in: expenseIds },
            status: {
              in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed],
            },
          },
          orderBy: { dueDate: 'asc' },
        })
      : [];
    return lenderItemsOf(
      loans.map((loan) => ({
        id: loan.id,
        name: loan.name,
        installmentAmount:
          loan.installmentAmount === null
            ? null
            : Number(loan.installmentAmount),
        balance: balanceOf(loan),
        charges: loan.charges.map((charge) => ({
          id: charge.id,
          date: charge.date,
          description: charge.description,
          installments: charge.installments,
          schedule: charge.schedule,
        })),
        occurrences: occurrences.filter(
          (o) => o.recurringExpenseId === loan.recurringExpense?.id,
        ),
      })),
      localToday().toISOString().slice(0, 10),
    );
  }

  /** How the payment splits; refuses what can't be saved. */
  private split(
    loans: LenderLoanItems[],
    input: RecordLenderPaymentInput,
    options: { fill?: boolean; preferDates?: number[] },
  ) {
    const items = loans.flatMap((loan) => loan.items);
    const kinds = new Map(items.map((item) => [item.id, item.kind]));
    const extras = loans.map((loan) => ({
      debtId: loan.debtId,
      amount: loan.extra,
    }));
    let picked = [...new Set(input.itemIds ?? [])];
    if (options.fill) {
      // Older clients: the chosen ones (or that date's), then oldest first.
      const prefer = new Set(options.preferDates ?? []);
      const first = items.filter(
        (item) =>
          picked.includes(item.id) ||
          (item.dueDate !== null &&
            prefer.has(new Date(`${item.dueDate}T00:00:00.000Z`).getTime())),
      );
      const rest = sortPayable(items.filter((item) => !first.includes(item)));
      const ordered = [...sortPayable(first), ...rest];
      const result = allocateToItems({
        amount: input.amount,
        items: ordered.map((item) => ({ ...item, dueDate: null })),
        picked: [],
        extras,
      });
      return { ...this.checked(result), kinds };
    }
    picked = picked.filter(Boolean);
    const result = allocateToItems({
      amount: input.amount,
      items,
      picked,
      receiverId: picked.length > 0 ? input.receiverId : null,
      extras,
    });
    return { ...this.checked(result), kinds };
  }

  private checked(result: ReturnType<typeof allocateToItems>) {
    if (result.error === 'overBalance') {
      throw new DebtOverpaymentError(
        `Payment amount exceeds what is owed by ${result.leftover}`,
      );
    }
    if (result.error) {
      throw new LenderPaymentSplitError(result.error, result.leftover);
    }
    return result;
  }

  /** What one item gets: an installment's or a scheduled payment's share. */
  private async allocate(
    tx: Tx,
    paymentId: string,
    part: { id: string; amount: number; settles: boolean },
    kind: 'installment' | 'occurrence',
  ) {
    if (kind === 'installment') {
      // Its paidAmount is worked out from its allocations (syncDebtStatus).
      await tx.debtPaymentAllocation.create({
        data: { paymentId, installmentId: part.id, amount: part.amount },
      });
      return;
    }
    const occurrence = await tx.recurringOccurrence.findUniqueOrThrow({
      where: { id: part.id },
    });
    await tx.debtPaymentAllocation.create({
      data: { paymentId, occurrenceId: part.id, amount: part.amount },
    });
    await tx.recurringOccurrence.update({
      where: { id: part.id },
      data: { paidAmount: cents(Number(occurrence.paidAmount) + part.amount) },
    });
    if (part.settles) {
      await this.recurring.markPaidInTransaction(
        tx,
        part.id,
        null,
        OccurrenceMatchSource.manual,
      );
    }
  }

  private lenderName(loans: LoanRow[]): string {
    const first = loans[0];
    return first?.lenderContact?.name ?? first?.lenderName ?? first?.name ?? '';
  }

  private async view(
    target: LenderTarget,
    loans: LoanRow[],
    items: LenderLoanItems[],
  ): Promise<LenderPaymentItems> {
    let lenderName = this.lenderName(loans);
    if (!lenderName && target.contactId) {
      const contact = await this.prisma.contact.findUnique({
        where: { id: target.contactId },
        select: { name: true },
      });
      lenderName = contact?.name ?? '';
    }
    return {
      contactId: target.contactId ?? undefined,
      lenderName,
      totalDue: cents(items.reduce((sum, loan) => sum + loan.balance, 0)),
      loans: items.map((loan) => ({
        debtId: loan.debtId,
        name: loan.name,
        balance: loan.balance,
        extra: loan.extra,
        items: loan.items.map((item) => ({
          id: item.id,
          kind:
            item.kind === 'installment'
              ? LenderItemKind.installment
              : LenderItemKind.occurrence,
          debtId: item.debtId,
          chargeId: item.chargeId ?? undefined,
          description: item.description ?? undefined,
          number: item.number,
          of: item.of,
          dueDate: item.dueDate
            ? new Date(`${item.dueDate}T00:00:00.000Z`)
            : undefined,
          amount: item.amount,
          paid: item.paid,
          due: item.due,
          overdue: item.overdue,
        })),
      })),
    };
  }
}
