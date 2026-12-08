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
  paysByInstallments,
  planReopenMove,
  sortPayable,
  type FreedMoney,
  type LenderLoanItems,
} from '@finnit/rules/lender-payment';
import { PrismaService } from '../../services/prisma.service';
import {
  ConflictError,
  DebtOverpaymentError,
  LenderPaymentSplitError,
  NotFoundError,
  ValidationError,
  LinkConflictError,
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
  LenderReopenOptions,
  RecordLenderPaymentInput,
  ReopenLenderPaymentInput,
  ReopenLenderPaymentResult,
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

const PAYMENT_OWNER_SQL = `SELECT d."userId" AS owner FROM "DebtPayment" p JOIN "Debt" d ON d."id" = p."debtId" WHERE p."id" = $1`;

/** A personal loan's payable item named by id, and what it covers. */
interface ResolvedItem {
  debtId: string;
  target: LenderTarget;
  /** The installments (or the one scheduled payment) it stands for. */
  ids: string[];
  kind: 'installment' | 'occurrence';
  /** The scheduled payment named (a Pagos row), if any. */
  occurrence: {
    id: string;
    status: OccurrenceStatus;
    transactionId: string | null;
    dueDate: Date;
    originalDueDate: Date | null;
    expectedAmount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
  } | null;
}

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
    if (input.transactionId) return this.recordExisting(userId, input, ids);
    const amount = input.amount ?? 0;
    if (!(amount > 0)) {
      throw new ValidationError('The payment must be greater than 0');
    }
    if (!input.accountId || !input.date) {
      throw new ValidationError('Give the account and the date of the payment');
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
    if (amount > owed + CENT) {
      throw new DebtOverpaymentError(
        `Payment amount (${amount}) exceeds what is owed (${owed})`,
      );
    }
    const account = await this.prisma.account.findFirst({
      where: { id: input.accountId, userId },
      select: { currency: true },
    });
    if (!account) throw new NotFoundError('Account not found');

    const split = this.split(
      await this.itemsOf(this.prisma, loans),
      { ...input, amount },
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
        amount,
        currency: account.currency,
        txnDate: date,
        description: touched.length === 1 ? touched[0].name : lender,
        merchantName: lender,
      },
      {
        id: ids.transactionId,
        clientWrittenAt: ids.clientWrittenAt,
        within: async (tx, movement) => {
          await this.writeSplit(tx, split, movement.id, date, ids.paymentIds);
        },
      },
    );
    return {
      transactionId: created.id,
      debtIds: split.byDebt.map((part) => part.debtId),
    };
  }

  /** The payments of a split, their allocations, and each loan's state. */
  private async writeSplit(
    tx: Tx,
    split: ReturnType<LenderPaymentsService['split']>,
    transactionId: string,
    date: Date,
    paymentIds?: Record<string, string>,
  ) {
    for (const part of split.byDebt) {
      const payment = await tx.debtPayment.create({
        data: {
          ...withClientId(paymentIds?.[part.debtId]),
          debtId: part.debtId,
          transactionId,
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
  }

  /**
   * An expense already recorded is the payment: its amount, account and
   * date; the same split rules as a new one.
   */
  private async recordExisting(
    userId: string,
    input: RecordLenderPaymentInput,
    ids: LenderPaymentIds,
  ): Promise<LenderPaymentResult> {
    const movementId = input.transactionId!;
    // A retried push: its payments were already made.
    for (const id of Object.values(ids.paymentIds ?? {})) {
      if (
        (await claimClientId(
          this.prisma,
          'DebtPayment',
          id,
          userId,
          PAYMENT_OWNER_SQL,
        )) === 'exists'
      ) {
        const made = await this.prisma.debtPayment.findMany({
          where: { transactionId: movementId, debt: { userId } },
          select: { debtId: true },
        });
        return {
          transactionId: movementId,
          debtIds: made.map((p) => p.debtId),
        };
      }
    }
    const movement = await this.linkableMovement(userId, movementId);
    const amount = cents(Number(movement.amount));
    const loans = await this.loans(this.prisma, userId, input);
    const owed = cents(loans.reduce((sum, loan) => sum + balanceOf(loan), 0));
    if (amount > owed + CENT) {
      throw new DebtOverpaymentError(
        `Payment amount (${amount}) exceeds what is owed (${owed})`,
      );
    }
    const split = this.split(
      await this.itemsOf(this.prisma, loans),
      { itemIds: input.itemIds, receiverId: input.receiverId, amount },
      {},
    );
    const touched = loans.filter((loan) =>
      split.byDebt.some((part) => part.debtId === loan.id),
    );
    const categoryId =
      touched.find((loan) => loan.recurringExpense?.categoryId)
        ?.recurringExpense?.categoryId ??
      (await defaultCategoryId(this.prisma, debtPaymentCategoryKey('loan')));
    await this.prisma.$transaction(async (tx) => {
      // A movement without a category takes the loan's (Loan Payments).
      if (
        categoryId &&
        (!movement.category ||
          movement.category.key === 'categories.uncategorized')
      ) {
        await tx.transaction.update({
          where: { id: movement.id },
          data: { categoryId },
        });
      }
      await this.writeSplit(
        tx,
        split,
        movement.id,
        toDateOnly(movement.txnDate),
        ids.paymentIds,
      );
    });
    return {
      transactionId: movement.id,
      debtIds: split.byDebt.map((part) => part.debtId),
    };
  }

  /** One of the user's expenses that counts and pays nothing yet. */
  private async linkableMovement(userId: string, transactionId: string) {
    const movement = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: {
        debtPayments: { select: { id: true } },
        recurringPayment: { select: { id: true } },
        category: { select: { key: true } },
      },
    });
    if (!movement) throw new NotFoundError('Transaction not found');
    if (movement.type !== TransactionType.expense) {
      throw new ValidationError('Only an expense can pay a loan');
    }
    if (movement.cancelledAt || movement.isPending) {
      throw new ValidationError(
        'A cancelled or pending movement cannot pay a loan',
      );
    }
    if (movement.debtPayments.length > 0 || movement.recurringPayment) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This movement already pays something else',
      );
    }
    return movement;
  }

  /**
   * linkLoanPayment on a personal loan's open payment or installment: the
   * expense pays exactly that item (or that date's installments) through
   * the lender rules. Its amount must be what they owe; otherwise
   * LENDER_PAYMENT_SPLIT needsReceiver (leftover = amount − due, negative
   * when short), so the app opens "Pagar a …" with the movement. Null when
   * the id is not a personal loan's open item (the regular link applies).
   */
  async linkExpense(
    userId: string,
    itemId: string,
    transactionId: string,
  ): Promise<{ debtId: string } | null> {
    const item = await this.resolveItem(this.prisma, userId, itemId);
    if (!item) return null;
    // Paid without a movement (before registering it): it only gets one.
    if (
      item.occurrence &&
      item.occurrence.status === OccurrenceStatus.paid &&
      !item.occurrence.transactionId &&
      Number(item.occurrence.paidAmount) === 0
    ) {
      return null;
    }
    const movement = await this.linkableMovement(userId, transactionId);
    const loans = await this.loans(this.prisma, userId, item.target);
    const open = (await this.itemsOf(this.prisma, loans))
      .flatMap((loan) => loan.items)
      .filter((i) => item.ids.includes(i.id));
    if (open.length === 0) {
      throw new ConflictError('This payment is already paid');
    }
    const due = cents(open.reduce((sum, i) => sum + i.due, 0));
    const amount = cents(Number(movement.amount));
    if (Math.abs(amount - due) >= CENT / 2) {
      throw new LenderPaymentSplitError('needsReceiver', cents(amount - due));
    }
    await this.record(userId, {
      contactId: item.target.contactId ?? undefined,
      debtId: item.target.debtId ?? undefined,
      transactionId,
      itemIds: open.map((i) => i.id),
    });
    return { debtId: item.debtId };
  }

  /**
   * A personal loan's item by id: an installment (`<chargeId>#<n>`), or a
   * scheduled payment (a loan scheduled by its debts stands for that
   * date's installments). Null for anything else.
   */
  async resolveItem(
    db: Tx | PrismaService,
    userId: string,
    itemId: string,
  ): Promise<ResolvedItem | null> {
    const targetOf = (debt: {
      id: string;
      lenderContactId: string | null;
    }): LenderTarget =>
      debt.lenderContactId
        ? { contactId: debt.lenderContactId }
        : { debtId: debt.id };
    if (itemId.includes('#')) {
      const row = await db.debtChargeInstallment.findFirst({
        where: { id: itemId, charge: { debt: { userId } } },
        include: {
          charge: {
            select: {
              installmentsPaid: true,
              debt: {
                select: {
                  id: true,
                  loanType: true,
                  installmentAmount: true,
                  lenderContactId: true,
                },
              },
            },
          },
        },
      });
      if (!row) throw new NotFoundError('Installment not found');
      const debt = row.charge.debt;
      if (debt.loanType !== LoanType.personal || !paysByInstallments(debt)) {
        return null;
      }
      if (row.number <= row.charge.installmentsPaid) {
        throw new ValidationError(
          'This installment was paid before registering the debt',
        );
      }
      return {
        debtId: debt.id,
        target: targetOf(debt),
        ids: [row.id],
        kind: 'installment',
        occurrence: null,
      };
    }
    const occurrence = await db.recurringOccurrence.findFirst({
      where: {
        id: itemId,
        recurringExpense: { userId, debtId: { not: null } },
      },
      include: { recurringExpense: { select: { debtId: true } } },
    });
    if (!occurrence) return null;
    const debt = await db.debt.findUniqueOrThrow({
      where: { id: occurrence.recurringExpense.debtId! },
      select: {
        id: true,
        loanType: true,
        installmentAmount: true,
        lenderContactId: true,
      },
    });
    if (debt.loanType !== LoanType.personal) return null;
    if (!paysByInstallments(debt)) {
      return {
        debtId: debt.id,
        target: targetOf(debt),
        ids: [occurrence.id],
        kind: 'occurrence',
        occurrence,
      };
    }
    const day = occurrence.originalDueDate ?? occurrence.dueDate;
    const rows = await db.debtChargeInstallment.findMany({
      where: { charge: { debtId: debt.id }, dueDate: day },
      include: { charge: { select: { installmentsPaid: true, date: true } } },
      orderBy: [{ charge: { date: 'asc' } }, { number: 'asc' }],
    });
    return {
      debtId: debt.id,
      target: targetOf(debt),
      ids: rows
        .filter((row) => row.number > row.charge.installmentsPaid)
        .map((row) => row.id),
      kind: 'installment',
      occurrence,
    };
  }

  /** The money on reopened items: which payment put it there. */
  private async freedOf(
    db: Tx | PrismaService,
    item: ResolvedItem,
  ): Promise<{ freed: FreedMoney[]; allocationIds: string[] }> {
    const allocations = await db.debtPaymentAllocation.findMany({
      where:
        item.kind === 'installment'
          ? { installmentId: { in: item.ids } }
          : { occurrenceId: { in: item.ids } },
      include: { payment: { select: { debtId: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const byPayment = new Map<string, FreedMoney>();
    for (const a of allocations) {
      const f = byPayment.get(a.paymentId) ?? {
        paymentId: a.paymentId,
        debtId: a.payment.debtId,
        amount: 0,
      };
      f.amount = cents(f.amount + Number(a.amount));
      byPayment.set(a.paymentId, f);
    }
    // A scheduled payment paid by a movement as a whole (no allocations).
    const o = item.occurrence;
    if (
      item.kind === 'occurrence' &&
      allocations.length === 0 &&
      o?.status === OccurrenceStatus.paid &&
      o.transactionId
    ) {
      const payment = await db.debtPayment.findUnique({
        where: {
          transactionId_debtId: {
            transactionId: o.transactionId,
            debtId: item.debtId,
          },
        },
      });
      if (payment) {
        const on =
          Number(o.paidAmount) > 0
            ? Number(o.paidAmount)
            : Number(o.expectedAmount);
        byPayment.set(payment.id, {
          paymentId: payment.id,
          debtId: item.debtId,
          amount: cents(Math.min(Number(payment.amount), on)),
        });
      }
    }
    return {
      freed: [...byPayment.values()].filter((f) => f.amount > 0),
      allocationIds: allocations.map((a) => a.id),
    };
  }

  /**
   * Reopening a personal loan's payment: what it frees and the person's
   * other open items that can receive it.
   */
  async reopenOptions(
    userId: string,
    itemId: string,
  ): Promise<LenderReopenOptions> {
    const item = await this.resolveItem(this.prisma, userId, itemId);
    if (!item) {
      throw new ValidationError(
        "Only a personal loan's payment moves its money",
      );
    }
    const { freed } = await this.freedOf(this.prisma, item);
    const loans = await this.loans(this.prisma, userId, item.target);
    const items = (await this.itemsOf(this.prisma, loans)).map((loan) => ({
      ...loan,
      items: loan.items.filter((i) => !item.ids.includes(i.id)),
    }));
    return {
      reopenedIds: item.ids,
      freed: cents(freed.reduce((sum, f) => sum + f.amount, 0)),
      receivers: await this.view(
        item.target,
        loans,
        items.filter((loan) => loan.items.length > 0 || loan.extra > 0),
      ),
    };
  }

  /**
   * Reopens a personal loan's payment (an installment, or a scheduled
   * payment and so its date's installments) and puts its money on other
   * open items of the same person: `itemIds` then `receiverId` (as a
   * payment), only `receiverId`, or oldest first. The movement and what
   * is owed in total stay; a loan's own money stays on it first, and money
   * moved to another of the person's loans moves its payment there (same
   * movement).
   */
  async reopen(
    userId: string,
    input: ReopenLenderPaymentInput,
  ): Promise<ReopenLenderPaymentResult> {
    const item = await this.resolveItem(this.prisma, userId, input.itemId);
    if (!item) {
      throw new ValidationError(
        "Only a personal loan's payment moves its money",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const { freed, allocationIds } = await this.freedOf(tx, item);
      const amount = cents(freed.reduce((sum, f) => sum + f.amount, 0));
      const loans = await this.loans(tx, userId, item.target);
      const lenderLoans = await this.itemsOf(tx, loans);
      const open = lenderLoans
        .flatMap((loan) => loan.items)
        .filter((i) => !item.ids.includes(i.id));
      const kinds = new Map(open.map((i) => [i.id, i.kind]));
      const plan =
        amount > 0
          ? planReopenMove({
              freed,
              items: open,
              itemIds: input.itemIds ?? [],
              receiverId: input.receiverId ?? null,
              extras: lenderLoans.map((loan) => ({
                debtId: loan.debtId,
                amount: loan.extra,
              })),
            })
          : null;
      if (plan?.error) {
        throw new LenderPaymentSplitError(
          plan.error,
          plan.error === 'nothingToReceive' ? amount : plan.leftover,
        );
      }

      const touched = new Set<string>([item.debtId]);
      await tx.debtPaymentAllocation.deleteMany({
        where: { id: { in: allocationIds } },
      });
      if (item.occurrence) {
        await this.recurring.reopenInTransaction(tx, item.occurrence.id);
      }
      if (item.kind === 'installment') {
        // Scheduled payments linked to a movement as a whole on that date
        // follow their installments again.
        const days = await tx.debtChargeInstallment.findMany({
          where: { id: { in: item.ids } },
          select: { dueDate: true },
        });
        const dates = days.flatMap((d) => (d.dueDate ? [d.dueDate] : []));
        if (dates.length > 0) {
          await tx.recurringOccurrence.updateMany({
            where: {
              recurringExpense: { debtId: item.debtId },
              status: OccurrenceStatus.paid,
              OR: [
                { dueDate: { in: dates }, originalDueDate: null },
                { originalDueDate: { in: dates } },
              ],
            },
            data: { transactionId: null, matchedBy: null },
          });
        }
      }

      // Payments that receive money on another loan (same movement).
      const elsewhere = new Map<string, string>();
      const paymentOn = async (paymentId: string, debtId: string) => {
        const key = `${paymentId}:${debtId}`;
        const known = elsewhere.get(key);
        if (known) return known;
        const from = await tx.debtPayment.findUniqueOrThrow({
          where: { id: paymentId },
        });
        const existing = from.transactionId
          ? await tx.debtPayment.findUnique({
              where: {
                transactionId_debtId: {
                  transactionId: from.transactionId,
                  debtId,
                },
              },
            })
          : null;
        const id =
          existing?.id ??
          (
            await tx.debtPayment.create({
              data: {
                debtId,
                transactionId: from.transactionId,
                isHistorical: from.isHistorical,
                amount: 0,
                date: from.date,
              },
            })
          ).id;
        elsewhere.set(key, id);
        return id;
      };
      const emptied = new Set<string>();
      for (const move of plan?.moves ?? []) {
        touched.add(move.toDebtId);
        let paymentId = move.paymentId;
        if (move.toDebtId !== move.fromDebtId) {
          paymentId = await paymentOn(move.paymentId, move.toDebtId);
          await tx.debtPayment.update({
            where: { id: paymentId },
            data: { amount: { increment: move.amount } },
          });
          await tx.debtPayment.update({
            where: { id: move.paymentId },
            data: { amount: { decrement: move.amount } },
          });
          emptied.add(move.paymentId);
        }
        if (!move.itemId) continue;
        const kind = kinds.get(move.itemId)!;
        const key =
          kind === 'installment'
            ? {
                paymentId_installmentId: {
                  paymentId,
                  installmentId: move.itemId,
                },
              }
            : {
                paymentId_occurrenceId: {
                  paymentId,
                  occurrenceId: move.itemId,
                },
              };
        const existing = await tx.debtPaymentAllocation.findUnique({
          where: key,
        });
        if (existing) {
          await tx.debtPaymentAllocation.update({
            where: { id: existing.id },
            data: { amount: { increment: move.amount } },
          });
        } else {
          await tx.debtPaymentAllocation.create({
            data: {
              paymentId,
              amount: move.amount,
              ...(kind === 'installment'
                ? { installmentId: move.itemId }
                : { occurrenceId: move.itemId }),
            },
          });
        }
        if (kind === 'occurrence') {
          const o = await tx.recurringOccurrence.update({
            where: { id: move.itemId },
            data: { paidAmount: { increment: move.amount } },
          });
          if (
            o.status !== OccurrenceStatus.paid &&
            Number(o.paidAmount) + CENT / 2 >= Number(o.expectedAmount)
          ) {
            await this.recurring.markPaidInTransaction(
              tx,
              o.id,
              null,
              OccurrenceMatchSource.manual,
            );
          }
        }
      }
      // A payment whose money all went to another loan.
      for (const id of emptied) {
        const payment = await tx.debtPayment.findUnique({ where: { id } });
        if (payment && Number(payment.amount) <= CENT / 2) {
          await tx.debtPayment.delete({ where: { id } });
        }
      }
      for (const debtId of touched) {
        await syncDebtStatus(tx, debtId);
        await this.recurring.resyncLoanOccurrences(tx, debtId);
      }
      return {
        debtIds: [...touched],
        moved: plan?.amount ?? 0,
        reopenedIds: item.ids,
      };
    });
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
    input: Pick<RecordLenderPaymentInput, 'itemIds' | 'receiverId'> & {
      amount: number;
    },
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
