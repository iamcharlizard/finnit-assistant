import { Injectable, Logger } from '@nestjs/common';
import {
  AccountType,
  LoanType,
  OccurrenceStatus,
  Prisma,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
  LinkConflictError,
} from '../../common/exceptions/graphql-error.exception';
import { effectOf } from '../../common/utils/balance-effect.util';
import { presentTransaction } from '../transactions/transaction.mapper';
import { addDays, DayKey, dayKey } from '../credit-cards/credit-card-cycle';
import { Debt } from './dto/debt.dto';
import {
  InstallmentsReversalCandidate,
  InstallmentsReversalOptions,
} from './dto/installments-reversal.dto';
import { DebtsService } from './debts.service';
import { LoanLinksService } from './loan-links.service';
import {
  fitsInstallment,
  fitsPurchase,
  fitsReversal,
  INSTALLMENT_AMOUNT_TOLERANCE,
  pickReversals,
  REVERSAL_AMOUNT_TOLERANCE,
} from './card-installments';

/** How far back an expense can be the purchase a credit reverses. */
const PURCHASE_LOOKBACK_DAYS = 60;

const date = (day: DayKey) => new Date(`${day}T00:00:00.000Z`);

const CREDIT_SELECT = {
  id: true,
  userId: true,
  accountId: true,
  type: true,
  amount: true,
  balanceEffect: true,
  txnDate: true,
  isPending: true,
  cancelledAt: true,
  account: { select: { type: true } },
  bankDifferenceOf: { select: { id: true } },
  transferFrom: { select: { id: true } },
  transferTo: { select: { id: true } },
  debtPayments: { select: { id: true } },
  debtCharge: { select: { id: true } },
  debtDisbursement: { select: { id: true } },
  debtReversal: { select: { id: true, name: true } },
} satisfies Prisma.TransactionSelect;

type CreditRow = Prisma.TransactionGetPayload<{
  select: typeof CREDIT_SELECT;
}>;

const PLAN_SELECT = {
  id: true,
  name: true,
  principal: true,
  startDate: true,
  installmentsTotal: true,
  linkedAccountId: true,
  purchaseTransactionId: true,
  reversalTransactionId: true,
  cardBalanceFrom: true,
  purchaseTransaction: {
    select: {
      id: true,
      amount: true,
      txnDate: true,
      merchantName: true,
      description: true,
      aliasName: true,
      isPrivate: true,
      alias: { select: { displayName: true, isPrivate: true } },
    },
  },
} satisfies Prisma.DebtSelect;

type PlanRow = Prisma.DebtGetPayload<{ select: typeof PLAN_SELECT }>;

/** An expense free to be a plan's purchase or an installment's charge. */
const FREE_EXPENSE = {
  type: TransactionType.expense,
  isPending: false,
  cancelledAt: null,
  debtPurchase: { is: null },
  debtPayments: { none: {} },
  recurringPayment: { is: null },
} satisfies Prisma.TransactionWhereInput;

/** What a plan's reversal is compared with: its purchase, else its terms. */
const anchorOf = (plan: PlanRow) =>
  plan.purchaseTransaction
    ? {
        amount: Number(plan.purchaseTransaction.amount),
        day: dayKey(plan.purchaseTransaction.txnDate),
      }
    : { amount: Number(plan.principal), day: dayKey(plan.startDate!) };

const nameOf = (row: {
  merchantName: string | null;
  description: string | null;
  aliasName: string | null;
  isPrivate: boolean;
  alias?: { displayName: string; isPrivate: boolean } | null;
}) => presentTransaction(row).displayName || null;

/**
 * A purchase on a credit card moved to installments (paso a meses): the
 * bank returns the whole purchase as a credit and bills it month by month.
 * The credit is linked to the plan (Debt.reversalTransactionId): it never
 * counts as a card payment, the purchase leaves the totals and each
 * installment links to its own charge on the card.
 */
@Injectable()
export class InstallmentsReversalService {
  private readonly logger = new Logger(InstallmentsReversalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly debts: DebtsService,
    private readonly links: LoanLinksService,
  ) {}

  /** The purchases a card's credit can be the reversal of. */
  async options(
    userId: string,
    transactionId: string,
  ): Promise<InstallmentsReversalOptions> {
    const credit = await this.credit(userId, transactionId);
    const amount = Math.abs(effectOf(credit));
    const day = dayKey(credit.txnDate);
    const plans = (await this.plansOf(credit.accountId)).filter(
      (p) => !p.reversalTransactionId && anchorOf(p).day <= day,
    );
    const expenses = await this.prisma.transaction.findMany({
      where: {
        ...FREE_EXPENSE,
        userId,
        accountId: credit.accountId,
        txnDate: {
          gte: date(addDays(day, -PURCHASE_LOOKBACK_DAYS)),
          lte: credit.txnDate,
        },
        amount: {
          gte: amount - REVERSAL_AMOUNT_TOLERANCE,
          lte: amount + REVERSAL_AMOUNT_TOLERANCE,
        },
      },
      select: {
        id: true,
        amount: true,
        txnDate: true,
        merchantName: true,
        description: true,
        aliasName: true,
        isPrivate: true,
        alias: { select: { displayName: true, isPrivate: true } },
      },
    });

    const candidates: InstallmentsReversalCandidate[] = [
      ...plans.map((plan) => {
        const anchor = anchorOf(plan);
        return {
          key: `plan:${plan.id}`,
          debtId: plan.id,
          debtName: plan.name,
          purchaseTransactionId: plan.purchaseTransactionId,
          purchaseName: plan.purchaseTransaction
            ? nameOf(plan.purchaseTransaction)
            : null,
          purchaseDate: date(anchor.day),
          amount: anchor.amount,
          installmentsTotal: plan.installmentsTotal,
          fits: fitsReversal({ amount, day }, anchor),
        };
      }),
      ...expenses.map((expense) => ({
        key: `purchase:${expense.id}`,
        debtId: null,
        debtName: null,
        purchaseTransactionId: expense.id,
        purchaseName: nameOf(expense),
        purchaseDate: expense.txnDate,
        amount: Number(expense.amount),
        installmentsTotal: null,
        fits: fitsReversal(
          { amount, day },
          { amount: Number(expense.amount), day: dayKey(expense.txnDate) },
        ),
      })),
    ].sort(
      (a, b) =>
        Number(b.fits) - Number(a.fits) ||
        b.purchaseDate.getTime() - a.purchaseDate.getTime(),
    );

    const linked = credit.debtReversal
      ? { debtId: credit.debtReversal.id, debtName: credit.debtReversal.name }
      : null;
    // Propose a plan when one alone fits, else an expense when one alone does.
    const fitting = (prefix: string) =>
      candidates.filter((c) => c.fits && c.key.startsWith(prefix));
    const plansFit = fitting('plan:');
    const expensesFit = fitting('purchase:');
    const suggested =
      plansFit.length === 1
        ? plansFit[0]
        : plansFit.length === 0 && expensesFit.length === 1
          ? expensesFit[0]
          : null;
    return {
      accountId: credit.accountId,
      amount,
      linked,
      suggestedKey: linked ? null : (suggested?.key ?? null),
      candidates,
    };
  }

  /**
   * Links the credit as the reversal of the plan (and, when the plan has
   * no purchase yet, `purchaseTransactionId` as its purchase); then the
   * card's installment charges link to the plan's installments.
   */
  async link(
    userId: string,
    debtId: string,
    transactionId: string,
    purchaseTransactionId?: string | null,
  ): Promise<Debt> {
    const plan = await this.prisma.debt.findFirst({
      where: { id: debtId, userId, loanType: LoanType.card_installments },
      select: PLAN_SELECT,
    });
    if (!plan) throw new NotFoundError('Purchase in installments not found');
    if (plan.cardBalanceFrom) {
      throw new LinkConflictError(
        'purchaseAlreadyLinked',
        "This purchase is already in the card's balance",
      );
    }
    const credit = await this.credit(userId, transactionId);
    if (credit.accountId !== plan.linkedAccountId) {
      throw new ValidationError(
        "The reversal must be a credit on the purchase's card",
      );
    }
    if (credit.debtReversal && credit.debtReversal.id !== debtId) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This credit is already the reversal of another purchase',
      );
    }
    if (
      plan.reversalTransactionId &&
      plan.reversalTransactionId !== transactionId
    ) {
      throw new LinkConflictError(
        'purchaseAlreadyLinked',
        'This purchase already has its reversal; unlink it first',
      );
    }
    const purchaseId =
      !plan.purchaseTransactionId && purchaseTransactionId
        ? await this.freePurchase(
            userId,
            plan.linkedAccountId,
            purchaseTransactionId,
          )
        : null;

    await this.prisma.inTransaction(async (tx) => {
      await tx.debt.update({
        where: { id: debtId },
        data: {
          reversalTransactionId: transactionId,
          ...(purchaseId && { purchaseTransactionId: purchaseId }),
        },
      });
      await this.linkInstallmentMovements(userId, debtId);
    });
    return this.debts.findById(debtId, userId);
  }

  /** The credit counts as a payment to the card again; links stay. */
  async unlink(userId: string, debtId: string): Promise<Debt> {
    const plan = await this.prisma.debt.findFirst({
      where: { id: debtId, userId, loanType: LoanType.card_installments },
      select: { id: true, reversalTransactionId: true },
    });
    if (!plan) throw new NotFoundError('Purchase in installments not found');
    if (!plan.reversalTransactionId) {
      throw new ValidationError('This purchase has no reversal linked');
    }
    await this.prisma.debt.update({
      where: { id: debtId },
      data: { reversalTransactionId: null },
    });
    return this.debts.findById(debtId, userId);
  }

  /**
   * The card's charges of a reversed plan's installments: each unlinked
   * expense after the purchase that fits exactly one installment without a
   * movement (open, overdue or paid without one), and is the only one that
   * fits it. Returns how many were linked.
   */
  async linkInstallmentMovements(
    userId: string,
    debtId: string,
  ): Promise<number> {
    const plan = await this.prisma.debt.findUniqueOrThrow({
      where: { id: debtId },
      select: {
        ...PLAN_SELECT,
        recurringExpense: {
          select: {
            occurrences: {
              where: { status: { not: OccurrenceStatus.skipped } },
              orderBy: { dueDate: 'asc' },
              select: {
                id: true,
                dueDate: true,
                expectedAmount: true,
                transactionId: true,
              },
            },
          },
        },
      },
    });
    const all = plan.recurringExpense?.occurrences ?? [];
    const open = all.filter((o) => !o.transactionId);
    if (!plan.linkedAccountId || open.length === 0) return 0;
    const since = anchorOf(plan).day;
    const expenses = await this.prisma.transaction.findMany({
      where: {
        ...FREE_EXPENSE,
        userId,
        accountId: plan.linkedAccountId,
        txnDate: { gte: date(since) },
        ...(plan.purchaseTransactionId && {
          id: { not: plan.purchaseTransactionId },
        }),
      },
      select: { id: true, amount: true, txnDate: true },
    });
    const first = all[0];
    const fitsOf = (expense: (typeof expenses)[number]) => {
      const charge = {
        amount: Number(expense.amount),
        day: dayKey(expense.txnDate),
      };
      const byDate = open.filter((o) =>
        fitsInstallment(charge, {
          amount: Number(o.expectedAmount),
          day: dayKey(o.dueDate),
        }),
      );
      if (byDate.length > 0 || !first || first.transactionId) return byDate;
      // The bank often charges the first installment with the reversal,
      // before the cut-off that bills it.
      const expected = Number(first.expectedAmount);
      const near =
        Math.abs(charge.amount - expected) <=
        Math.max(1, expected * INSTALLMENT_AMOUNT_TOLERANCE);
      return near && charge.day >= since && charge.day <= dayKey(first.dueDate)
        ? [first]
        : [];
    };
    const fits = new Map(expenses.map((e) => [e.id, fitsOf(e)]));
    let linked = 0;
    for (const expense of expenses) {
      const targets = fits.get(expense.id)!;
      if (targets.length !== 1) continue;
      const target = targets[0];
      const rivals = expenses.filter((e) =>
        fits.get(e.id)!.some((o) => o.id === target.id),
      );
      if (rivals.length !== 1) continue;
      await this.links.link(userId, target.id, expense.id);
      linked += 1;
    }
    return linked;
  }

  /**
   * After a bank sync: new credits on credit cards that clearly reverse a
   * plan's purchase (one credit for one plan) get linked; a plan without
   * its purchase also takes the only expense that fits it.
   */
  async linkSynced(userId: string, transactionIds: string[]): Promise<number> {
    if (transactionIds.length === 0) return 0;
    const rows = await this.prisma.transaction.findMany({
      where: {
        id: { in: transactionIds },
        userId,
        account: { type: AccountType.credit },
        isPending: false,
        cancelledAt: null,
        debtReversal: { is: null },
      },
      select: CREDIT_SELECT,
    });
    const credits = rows.filter((row) => !this.creditProblem(row));
    let linked = 0;
    for (const accountId of new Set(credits.map((c) => c.accountId))) {
      const plans = (await this.plansOf(accountId)).filter(
        (p) => !p.reversalTransactionId,
      );
      const picked = pickReversals(
        credits
          .filter((c) => c.accountId === accountId)
          .map((c) => ({
            id: c.id,
            amount: effectOf(c),
            day: dayKey(c.txnDate),
          })),
        plans.map((p) => ({ debtId: p.id, ...anchorOf(p) })),
      );
      linked += await this.linkPicked(userId, plans, picked);
    }
    return linked;
  }

  /** After a plan is created: its reversal, when one credit clearly is. */
  async linkFor(userId: string, debtId: string): Promise<boolean> {
    const plan = await this.prisma.debt.findFirst({
      where: {
        id: debtId,
        userId,
        loanType: LoanType.card_installments,
        reversalTransactionId: null,
        // Put in the card's balance by the user: no reversal to find.
        cardBalanceFrom: null,
        startDate: { not: null },
      },
      select: PLAN_SELECT,
    });
    if (!plan?.linkedAccountId) return false;
    const anchor = anchorOf(plan);
    const rows = await this.prisma.transaction.findMany({
      where: {
        userId,
        accountId: plan.linkedAccountId,
        isPending: false,
        cancelledAt: null,
        debtReversal: { is: null },
        txnDate: { gte: date(anchor.day) },
      },
      select: CREDIT_SELECT,
    });
    const credits = rows
      .filter((row) => !this.creditProblem(row))
      .map((c) => ({ id: c.id, amount: effectOf(c), day: dayKey(c.txnDate) }))
      .filter((c) => fitsReversal(c, anchor));
    if (credits.length === 0) return false;
    const plans = (await this.plansOf(plan.linkedAccountId)).filter(
      (p) => !p.reversalTransactionId,
    );
    const picked = pickReversals(
      credits,
      plans.map((p) => ({ debtId: p.id, ...anchorOf(p) })),
    );
    if (!picked.has(debtId)) return false;
    const only = new Map([[debtId, picked.get(debtId)!]]);
    return (await this.linkPicked(userId, plans, only)) > 0;
  }

  private async linkPicked(
    userId: string,
    plans: PlanRow[],
    picked: Map<string, string>,
  ): Promise<number> {
    let linked = 0;
    for (const [debtId, creditId] of picked) {
      const plan = plans.find((p) => p.id === debtId)!;
      try {
        const purchaseId = plan.purchaseTransactionId
          ? null
          : await this.purchaseFor(userId, plan, creditId);
        await this.link(userId, debtId, creditId, purchaseId);
        linked += 1;
      } catch (error) {
        this.logger.warn(
          `Linking the reversal of ${debtId} failed: ${(error as Error).message}`,
        );
      }
    }
    return linked;
  }

  /** The only free expense on the card that fits the plan's purchase. */
  private async purchaseFor(
    userId: string,
    plan: PlanRow,
    creditId: string,
  ): Promise<string | null> {
    const credit = await this.prisma.transaction.findUniqueOrThrow({
      where: { id: creditId },
      select: { txnDate: true },
    });
    const purchaseDay = dayKey(plan.startDate!);
    const expenses = await this.prisma.transaction.findMany({
      where: {
        ...FREE_EXPENSE,
        userId,
        accountId: plan.linkedAccountId!,
        txnDate: {
          gte: date(addDays(purchaseDay, -PURCHASE_LOOKBACK_DAYS)),
          lte: credit.txnDate,
        },
      },
      select: { id: true, amount: true, txnDate: true },
    });
    const fitting = expenses.filter((e) =>
      fitsPurchase(
        { amount: Number(e.amount), day: dayKey(e.txnDate) },
        { principal: Number(plan.principal), purchaseDay },
      ),
    );
    return fitting.length === 1 ? fitting[0].id : null;
  }

  /** An expense on the card that can be the plan's purchase. */
  private async freePurchase(
    userId: string,
    cardId: string,
    transactionId: string,
  ): Promise<string> {
    const purchase = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      select: {
        id: true,
        type: true,
        accountId: true,
        debtPurchase: { select: { id: true } },
        debtPayments: { select: { id: true } },
        recurringPayment: { select: { id: true } },
      },
    });
    if (!purchase) throw new NotFoundError('Transaction not found');
    if (
      purchase.type !== TransactionType.expense ||
      purchase.accountId !== cardId
    ) {
      throw new ValidationError(
        'The purchase must be an expense on the same card',
      );
    }
    if (purchase.debtPurchase) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This expense is already the purchase of another plan',
      );
    }
    if (purchase.debtPayments.length > 0 || purchase.recurringPayment) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This movement already pays something else',
      );
    }
    return purchase.id;
  }

  /**
   * A credit on one of the user's credit cards that can be a purchase's
   * reversal (ValidationError otherwise). Also used by the plan's creation.
   */
  async credit(userId: string, transactionId: string): Promise<CreditRow> {
    const row = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      select: CREDIT_SELECT,
    });
    if (!row) throw new NotFoundError('Transaction not found');
    const problem = this.creditProblem(row);
    if (problem) throw new ValidationError(problem);
    return row;
  }

  /** Why a movement can't be a reversal; null when it can. */
  private creditProblem(row: CreditRow): string | null {
    if (row.account.type !== AccountType.credit) {
      return 'Only a credit on a credit card can be a purchase moving to installments';
    }
    if (effectOf(row) <= 0) {
      return 'Only a credit (money back on the card) can be a reversal';
    }
    if (row.isPending || row.cancelledAt) {
      return 'A pending or cancelled movement cannot be a reversal';
    }
    if (row.bankDifferenceOf) {
      return 'The difference with the bank cannot be a reversal';
    }
    if (row.transferFrom || row.transferTo) {
      return 'A transfer cannot be a reversal';
    }
    if (row.debtPayments.length > 0 || row.debtCharge || row.debtDisbursement) {
      return 'This movement belongs to a loan';
    }
    return null;
  }

  /** The card's purchases in installments with a purchase date and months. */
  private plansOf(accountId: string): Promise<PlanRow[]> {
    return this.prisma.debt.findMany({
      where: {
        linkedAccountId: accountId,
        loanType: LoanType.card_installments,
        // Put in the card's balance by the user: never reversed.
        cardBalanceFrom: null,
        startDate: { not: null },
        installmentsTotal: { not: null },
      },
      select: PLAN_SELECT,
      orderBy: { startDate: 'desc' },
    });
  }
}
