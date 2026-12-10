import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  AccountType,
  DebtStatus,
  LoanType,
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  CardPlanBalanceError,
  NotFoundError,
  ValidationError,
  LinkConflictError,
} from '../../common/exceptions/graphql-error.exception';
import { localToday } from '../../common/utils/local-date.util';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { DayKey, dayKey } from '../credit-cards/credit-card-cycle';
import { Debt } from './dto/debt.dto';
import {
  CardInstallmentLinkOptions,
  CardInstallmentLinkPlan,
} from './dto/card-installment-link.dto';
import { DebtsService } from './debts.service';
import { syncDebtStatus } from './debt-ledger';
import { namesMatch } from './loan-links';
import {
  fitsInstallment,
  fitsPurchase,
  moveInstallment,
  scheduleError,
} from './card-installments';
import { ensureCardSchedule, refreshCardPlan } from './card-schedule';
import { CardPlanBalance, UpdateCardInstallmentInput } from './dto/debt.dto';
import {
  addPlanToCardBalance,
  assertCardPlanBalance,
} from './card-plan-balance';
import { balanceOf } from './debt-ledger';
import { toDateOnly } from '../recurring-expenses/schedule.util';

type Client = Prisma.TransactionClient | PrismaService;

const PLAN_SELECT = {
  id: true,
  name: true,
  description: true,
  principal: true,
  startDate: true,
  installmentsTotal: true,
  installmentAmount: true,
  totalToRepay: true,
  purchaseTransactionId: true,
  reversalTransactionId: true,
  cardBalanceFrom: true,
  linkedAccount: {
    select: {
      creditCardTerms: { select: { statementDay: true, paymentDueDay: true } },
    },
  },
  recurringExpense: {
    select: {
      id: true,
      merchantPattern: true,
      categoryId: true,
      occurrences: {
        where: { status: { not: OccurrenceStatus.skipped } },
        orderBy: { dueDate: 'asc' as const },
        select: {
          id: true,
          dueDate: true,
          originalDueDate: true,
          expectedAmount: true,
          status: true,
          transactionId: true,
        },
      },
    },
  },
} satisfies Prisma.DebtSelect;

type PlanRow = Prisma.DebtGetPayload<{ select: typeof PLAN_SELECT }>;

const textOf = (t: {
  merchantName: string | null;
  description: string | null;
}) => t.merchantName || t.description || '';

/**
 * Purchases on a credit card paid in installments, from the movements'
 * side: an expense on the card is the whole purchase (its charge) or one
 * monthly installment. A purchase whose charge is on the card is in the
 * card's balance: its installments are billed by the card at each cut-off
 * (paid without a movement), so they never count as spending twice.
 */
@Injectable()
export class CardInstallmentsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CardInstallmentsService.name);

  /** Every morning: the installments the cards billed overnight. */
  @Cron('30 5 * * *', {
    name: 'card-installments-billing',
    timeZone: 'America/Mexico_City',
  })
  async runDaily(): Promise<void> {
    try {
      await this.billInstallments(this.prisma, null, localToday());
    } catch (error) {
      this.logger.error('Card installments billing failed', error as Error);
    }
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly debts: DebtsService,
    private readonly recurring: RecurringExpensesService,
  ) {}

  async linkOptions(
    userId: string,
    transactionId: string,
  ): Promise<CardInstallmentLinkOptions> {
    const movement = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: {
        account: { select: { id: true, type: true } },
        debtPurchase: {
          select: { id: true, name: true, installmentsTotal: true },
        },
        recurringPayment: {
          select: {
            id: true,
            dueDate: true,
            originalDueDate: true,
            recurringExpense: { select: { debtId: true } },
          },
        },
      },
    });
    if (!movement) throw new NotFoundError('Transaction not found');
    if (
      movement.type !== TransactionType.expense ||
      movement.account.type !== AccountType.credit
    ) {
      throw new ValidationError(
        'Only an expense on a credit card can be part of a purchase in installments',
      );
    }

    const plans = await this.plansOf(this.prisma, userId, movement.accountId);
    const day = dayKey(movement.txnDate);
    const amount = Number(movement.amount);
    const text = textOf(movement);
    const today = dayKey(localToday());

    let linked: CardInstallmentLinkOptions['linked'];
    if (movement.debtPurchase) {
      linked = {
        debtId: movement.debtPurchase.id,
        name: movement.debtPurchase.name,
        purchase: true,
        installmentsTotal: movement.debtPurchase.installmentsTotal ?? 0,
      };
    } else if (movement.recurringPayment?.recurringExpense.debtId) {
      const plan = plans.find(
        (p) => p.id === movement.recurringPayment!.recurringExpense.debtId,
      );
      if (plan) {
        linked = {
          debtId: plan.id,
          name: plan.name,
          purchase: false,
          occurrenceId: movement.recurringPayment.id,
          number: numberOf(plan, movement.recurringPayment.id),
          installmentsTotal: plan.installmentsTotal ?? 0,
        };
      }
    }

    const options: (CardInstallmentLinkPlan & { score: number })[] = plans.map(
      (plan) => {
        const purchaseDay = dayKey(plan.startDate!);
        const occurrences = plan.recurringExpense?.occurrences ?? [];
        const withMovement = occurrences.some((o) => o.transactionId);
        const purchaseLinked = Boolean(plan.purchaseTransactionId);
        // Put in the card's balance by the user (no charge of its own):
        // like a linked purchase, the card bills its installments.
        const inBalance = purchaseLinked || Boolean(plan.cardBalanceFrom);
        // The bank reversed the purchase (moved to installments): the card
        // bills it month by month, each installment with its charge.
        const reversed = Boolean(plan.reversalTransactionId);
        const purchaseFits = fitsPurchase(
          { amount, day },
          { principal: Number(plan.principal), purchaseDay },
        );
        const nameMatches = namesMatch(
          text,
          [plan.recurringExpense?.merchantPattern, plan.name, plan.description],
          new Set(),
        );
        const installments =
          inBalance && !reversed
            ? []
            : occurrences
                .filter(
                  (o) =>
                    !o.transactionId &&
                    (o.status !== OccurrenceStatus.paid ||
                      o.transactionId === null),
                )
                .map((o) => {
                  const due = dayKey(o.dueDate);
                  const expected = Number(o.expectedAmount);
                  return {
                    occurrenceId: o.id,
                    number: numberOf(plan, o.id),
                    dueDate: o.dueDate,
                    amount: expected,
                    fits: fitsInstallment(
                      { amount, day },
                      { amount: expected, day: due },
                    ),
                    state:
                      o.status === OccurrenceStatus.paid
                        ? 'paid_without_movement'
                        : o.status === OccurrenceStatus.missed || due < today
                          ? 'overdue'
                          : 'open',
                  };
                });
        const canLinkPurchase = !inBalance && (!withMovement || reversed);
        const score =
          (nameMatches ? 4 : 0) +
          (canLinkPurchase && purchaseFits ? 3 : 0) +
          (installments.some((i) => i.fits) ? 2 : 0);
        return {
          debtId: plan.id,
          name: plan.name,
          principal: Number(plan.principal),
          installmentsTotal: plan.installmentsTotal ?? 0,
          installmentAmount: Number(plan.installmentAmount ?? 0),
          purchaseDate: plan.startDate!,
          purchaseLinked,
          reversed,
          canLinkPurchase,
          purchaseFits,
          nameMatches,
          installments,
          score,
        };
      },
    );
    options.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

    // Suggest only what fits: the purchase, else the closest installment.
    let suggestedDebtId: string | undefined;
    let suggestedOccurrenceId: string | undefined;
    if (!linked) {
      const best = options.find(
        (o) =>
          (o.canLinkPurchase && o.purchaseFits) ||
          o.installments.some((i) => i.fits),
      );
      if (best) {
        suggestedDebtId = best.debtId;
        if (!(best.canLinkPurchase && best.purchaseFits)) {
          suggestedOccurrenceId = closest(best.installments, day)?.occurrenceId;
        }
      }
    }
    return {
      accountId: movement.accountId,
      linked,
      suggestedDebtId,
      suggestedOccurrenceId,
      plans: options.map((plan) => {
        const { score, ...rest } = plan;
        void score;
        return rest;
      }),
    };
  }

  /** Plans from before every installment was stored get the rest. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      const plans = await this.prisma.debt.findMany({
        where: {
          loanType: LoanType.card_installments,
          status: DebtStatus.active,
        },
        select: { id: true },
      });
      for (const plan of plans) {
        await this.prisma.$transaction((tx) => ensureCardSchedule(tx, plan.id));
      }
    } catch (error) {
      this.logger.warn(
        `Card installments backfill failed: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Changes one installment: its day (on the card's cut-off that bills
   * it; with `shiftFollowing`, the next ones go to the following cut-offs)
   * and its amount. Days stay in
   * order after the purchase; the plan then owes the installments' sum. A
   * paid one without a movement moves its payment too; one paid by a
   * movement keeps the movement's amount.
   */
  async updateInstallment(
    userId: string,
    input: UpdateCardInstallmentInput,
  ): Promise<Debt> {
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: {
        id: input.occurrenceId,
        recurringExpense: {
          userId,
          debt: { loanType: LoanType.card_installments },
        },
      },
      include: { recurringExpense: { select: { id: true, debtId: true } } },
    });
    if (!occurrence) throw new NotFoundError('Installment not found');
    const debtId = occurrence.recurringExpense.debtId!;
    const debt = await this.prisma.debt.findUniqueOrThrow({
      where: { id: debtId },
      select: {
        startDate: true,
        principal: true,
        linkedAccount: {
          select: {
            creditCardTerms: {
              select: { statementDay: true, paymentDueDay: true },
            },
          },
        },
      },
    });
    const terms = debt.linkedAccount?.creditCardTerms ?? null;

    await this.prisma.$transaction(async (tx) => {
      await ensureCardSchedule(tx, debtId);
      const all = await tx.recurringOccurrence.findMany({
        where: {
          recurringExpenseId: occurrence.recurringExpense.id,
          status: { not: OccurrenceStatus.skipped },
        },
        orderBy: { dueDate: 'asc' },
      });
      const index = all.findIndex((o) => o.id === occurrence.id);
      const before = all.map((o) => dayKey(o.dueDate));
      const days = input.dueDate
        ? moveInstallment(
            before,
            index,
            dayKey(toDateOnly(new Date(input.dueDate))),
            input.shiftFollowing ?? false,
            terms,
          )
        : before;
      const amounts = all.map((o, i) =>
        i === index && input.amount != null
          ? Math.round(input.amount * 100) / 100
          : Number(o.expectedAmount),
      );
      const error = scheduleError(
        days.map((day, i) => ({ day, amount: amounts[i] })),
        debt.startDate ? dayKey(debt.startDate) : days[0],
      );
      if (error) {
        throw new ValidationError(
          error === 'dates'
            ? 'Installments go after the purchase, one per day, in order'
            : 'Installments must be above 0',
        );
      }
      const total = amounts.reduce((sum, a) => sum + a, 0);
      if (total < Number(debt.principal) - 0.01) {
        throw new ValidationError('The installments do not cover the purchase');
      }

      const changed = all
        .map((o, i) => ({ o, i }))
        .filter(
          ({ o, i }) =>
            days[i] !== before[i] || amounts[i] !== Number(o.expectedAmount),
        );
      // Out of the way first: two installments can't share a day.
      for (const { o, i } of changed) {
        if (days[i] === before[i]) continue;
        await tx.recurringOccurrence.update({
          where: { id: o.id },
          data: { dueDate: new Date(Date.UTC(1900, 0, 1 + i)) },
        });
      }
      const today = toDateOnly(new Date());
      for (const { o, i } of changed) {
        const dueDate = new Date(`${days[i]}T00:00:00.000Z`);
        await tx.recurringOccurrence.update({
          where: { id: o.id },
          data: {
            dueDate,
            expectedAmount: amounts[i],
            // A missed one moved ahead is open again.
            ...(o.status === OccurrenceStatus.missed &&
              dueDate >= today && { status: OccurrenceStatus.upcoming }),
          },
        });
        // Paid before registering it: its payment follows.
        if (o.status === OccurrenceStatus.paid && !o.transactionId) {
          const payment = await tx.debtPayment.findFirst({
            where: {
              debtId,
              transactionId: null,
              chargeId: null,
              date: o.dueDate,
            },
          });
          if (payment) {
            await tx.debtPayment.update({
              where: { id: payment.id },
              data: { date: dueDate, amount: amounts[i] },
            });
          }
        }
      }
      await refreshCardPlan(tx, debtId);
      await syncDebtStatus(tx, debtId);
    });
    return this.debts.findById(debtId, userId);
  }

  /** The movement is the card's charge of the whole purchase. */
  async linkPurchase(
    userId: string,
    debtId: string,
    transactionId: string,
  ): Promise<Debt> {
    const plan = await this.prisma.debt.findFirst({
      where: { id: debtId, userId, loanType: LoanType.card_installments },
      select: PLAN_SELECT_WITH_ACCOUNT,
    });
    if (!plan) throw new NotFoundError('Purchase in installments not found');
    if (plan.purchaseTransactionId) {
      throw new LinkConflictError(
        'purchaseAlreadyLinked',
        'This purchase already has its charge; unlink it first',
      );
    }
    if (plan.cardBalanceFrom) {
      throw new LinkConflictError(
        'purchaseAlreadyLinked',
        "This purchase is already in the card's balance",
      );
    }
    if (
      !plan.reversalTransactionId &&
      plan.recurringExpense?.occurrences.some((o) => o.transactionId)
    ) {
      throw new LinkConflictError(
        'purchaseAlreadyLinked',
        'Its installments are already linked to movements: the purchase is not on the card as a whole',
      );
    }
    const movement = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: {
        debtPurchase: { select: { id: true } },
        debtPayments: { select: { id: true } },
        recurringPayment: { select: { id: true } },
      },
    });
    if (!movement) throw new NotFoundError('Transaction not found');
    if (
      movement.type !== TransactionType.expense ||
      movement.accountId !== plan.linkedAccountId
    ) {
      throw new ValidationError(
        'The purchase must be an expense on the same card',
      );
    }
    if (
      movement.debtPurchase ||
      movement.debtPayments.length > 0 ||
      movement.recurringPayment
    ) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This movement already pays something else',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.debt.update({
        where: { id: debtId },
        data: { purchaseTransactionId: movement.id },
      });
      // A reversed purchase is billed month by month, never by the card.
      if (!plan.reversalTransactionId) {
        await this.billInstallments(tx, debtId, localToday());
      }
    });
    return this.debts.findById(debtId, userId);
  }

  /** The purchase no longer has its charge; billed installments stay paid. */
  async unlinkPurchase(userId: string, debtId: string): Promise<Debt> {
    const plan = await this.prisma.debt.findFirst({
      where: { id: debtId, userId, loanType: LoanType.card_installments },
      select: { id: true, purchaseTransactionId: true },
    });
    if (!plan) throw new NotFoundError('Purchase in installments not found');
    if (!plan.purchaseTransactionId) {
      throw new ValidationError('This purchase has no charge linked');
    }
    await this.prisma.debt.update({
      where: { id: debtId },
      data: { purchaseTransactionId: null },
    });
    return this.debts.findById(debtId, userId);
  }

  /**
   * An existing plan without its charge on a manual card goes in the card's
   * balance: `included`, the balance already has what is left of it; `add`,
   * an adjustment adds what is left now. Either way the card bills its
   * installments from today (those already due are billed now).
   */
  async setCardPlanBalance(
    userId: string,
    debtId: string,
    mode: CardPlanBalance,
  ): Promise<Debt> {
    const plan = await this.prisma.debt.findFirst({
      where: { id: debtId, userId },
      select: {
        id: true,
        loanType: true,
        linkedAccountId: true,
        purchaseTransactionId: true,
        reversalTransactionId: true,
        cardBalanceFrom: true,
      },
    });
    if (!plan) throw new NotFoundError('Purchase in installments not found');
    await assertCardPlanBalance(this.prisma, userId, plan);
    const today = localToday();
    await this.prisma.$transaction(async (tx) => {
      // Claimed in the write: a second call finds the date set.
      const claimed = await tx.debt.updateMany({
        where: { id: debtId, cardBalanceFrom: null },
        data: { cardBalanceFrom: today },
      });
      if (claimed.count === 0) {
        throw new CardPlanBalanceError(
          "This purchase is already in the card's balance",
        );
      }
      if (mode === CardPlanBalance.add) {
        const debt = await tx.debt.findUniqueOrThrow({
          where: { id: debtId },
          include: { charges: true, payments: true },
        });
        await addPlanToCardBalance(tx, {
          userId,
          accountId: plan.linkedAccountId!,
          amount: balanceOf(debt),
          date: today,
        });
      }
      await this.billInstallments(tx, debtId, today);
    });
    return this.debts.findById(debtId, userId);
  }

  /**
   * The installments a card already billed of purchases whose charge is on
   * the card, or that the user put in the card's balance (cardBalanceFrom):
   * paid without a movement (the purchase was the spending) up to `today`.
   * Every such plan when no id is given (the daily job).
   */
  async billInstallments(
    client: Client,
    debtId: string | null,
    today: Date,
  ): Promise<number> {
    const plans = await client.debt.findMany({
      where: {
        ...(debtId ? { id: debtId } : {}),
        loanType: LoanType.card_installments,
        OR: [
          { purchaseTransactionId: { not: null } },
          { cardBalanceFrom: { not: null } },
        ],
        // Reversed when it moved to installments: billed month by month.
        reversalTransactionId: null,
        status: DebtStatus.active,
      },
      select: {
        id: true,
        recurringExpense: {
          select: {
            occurrences: {
              where: {
                dueDate: { lte: today },
                transactionId: null,
                status: {
                  in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed],
                },
              },
              select: { id: true, dueDate: true, expectedAmount: true },
            },
          },
        },
      },
    });
    let billed = 0;
    const run = async (tx: Prisma.TransactionClient) => {
      for (const plan of plans) {
        for (const o of plan.recurringExpense?.occurrences ?? []) {
          const paid = await this.recurring.markPaidInTransaction(
            tx,
            o.id,
            null,
            OccurrenceMatchSource.manual,
          );
          if (!paid) continue;
          // Billed by the card: the purchase already counted as spending.
          await tx.debtPayment.create({
            data: {
              debtId: plan.id,
              isHistorical: true,
              amount: o.expectedAmount,
              date: o.dueDate,
            },
          });
          billed += 1;
        }
        await syncDebtStatus(tx, plan.id);
      }
    };
    if ('$transaction' in client) {
      await client.$transaction(run);
    } else {
      await run(client);
    }
    if (billed > 0) {
      this.logger.log(`Billed ${billed} card installments`);
    }
    return billed;
  }

  /**
   * After a bank sync: an expense that is clearly the whole purchase of a
   * plan on that card (its amount, within days of the purchase, naming it,
   * the only candidate) becomes its charge.
   */
  async linkSyncedPurchases(
    userId: string,
    transactionIds: string[],
  ): Promise<number> {
    if (transactionIds.length === 0) return 0;
    const created = await this.prisma.transaction.findMany({
      where: {
        id: { in: transactionIds },
        userId,
        type: TransactionType.expense,
        account: { type: AccountType.credit },
        debtPurchase: { is: null },
        debtPayments: { none: {} },
        recurringPayment: { is: null },
      },
    });
    let linked = 0;
    for (const accountId of new Set(created.map((m) => m.accountId))) {
      linked += await this.linkPurchasesOn(
        userId,
        accountId,
        created.filter((m) => m.accountId === accountId),
      );
    }
    return linked;
  }

  private async linkPurchasesOn(
    userId: string,
    accountId: string,
    movements: {
      id: string;
      amount: Prisma.Decimal;
      txnDate: Date;
      merchantName: string | null;
      description: string | null;
    }[],
  ): Promise<number> {
    const plans = (await this.plansOf(this.prisma, userId, accountId)).filter(
      (p) =>
        !p.purchaseTransactionId &&
        // Already in the card's balance: no charge of its own to find.
        !p.cardBalanceFrom &&
        (Boolean(p.reversalTransactionId) ||
          !p.recurringExpense?.occurrences.some((o) => o.transactionId)),
    );
    if (plans.length === 0) return 0;
    let linked = 0;
    const taken = new Set<string>();
    for (const plan of plans) {
      const purchaseDay = dayKey(plan.startDate!);
      const candidates = movements.filter(
        (m) =>
          !taken.has(m.id) &&
          fitsPurchase(
            { amount: Number(m.amount), day: dayKey(m.txnDate) },
            { principal: Number(plan.principal), purchaseDay },
          ) &&
          namesMatch(
            textOf(m),
            [
              plan.recurringExpense?.merchantPattern,
              plan.name,
              plan.description,
            ],
            new Set(),
          ),
      );
      if (candidates.length !== 1) continue;
      taken.add(candidates[0].id);
      await this.linkPurchase(userId, plan.id, candidates[0].id);
      linked += 1;
    }
    return linked;
  }

  /** The user's purchases in installments on a card, still owing. */
  private plansOf(
    client: Client,
    userId: string,
    accountId: string,
  ): Promise<PlanRow[]> {
    return client.debt.findMany({
      where: {
        userId,
        linkedAccountId: accountId,
        loanType: LoanType.card_installments,
        startDate: { not: null },
        installmentsTotal: { not: null },
      },
      select: PLAN_SELECT,
      orderBy: { startDate: 'desc' },
    });
  }
}

const PLAN_SELECT_WITH_ACCOUNT = {
  ...PLAN_SELECT,
  linkedAccountId: true,
} satisfies Prisma.DebtSelect;

/** Which installment an occurrence is: its place among the stored ones. */
function numberOf(plan: PlanRow, occurrenceId: string): number {
  const index = (plan.recurringExpense?.occurrences ?? []).findIndex(
    (o) => o.id === occurrenceId,
  );
  return index + 1 || 1;
}

function closest<T extends { dueDate: Date }>(
  items: T[],
  day: DayKey,
): T | undefined {
  const time = Date.parse(`${day}T00:00:00Z`);
  let best: T | undefined;
  for (const item of items) {
    if (
      !best ||
      Math.abs(item.dueDate.getTime() - time) <
        Math.abs(best.dueDate.getTime() - time)
    ) {
      best = item;
    }
  }
  return best;
}
