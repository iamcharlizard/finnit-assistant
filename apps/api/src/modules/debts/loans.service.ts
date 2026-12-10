import { Injectable, Logger } from '@nestjs/common';
import {
  appliedEffect,
  moveBalance,
} from '../../common/utils/balance-effect.util';
import {
  DebtChargeDestination,
  DebtKind,
  LendingMethod,
  DebtStatus,
  LoanInterestMode,
  LoanType,
  OccurrenceMatchSource,
  OccurrenceStatus,
  Prisma,
  RecurringExpenseKind,
  RecurringFrequency,
  RecurringTrackingMode,
  TransactionType,
  AccountType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  claimClientId,
  clientStamp,
  withClientId,
} from '../../common/sync/versioning';
import {
  CardPlanBalanceError,
  DebtOverpaymentError,
  NotFoundError,
  ValidationError,
  LinkConflictError,
} from '../../common/exceptions/graphql-error.exception';
import {
  PaidHistoryItem,
  RecurringExpensesService,
} from '../recurring-expenses/recurring-expenses.service';
import {
  RecurringSuggestionsService,
  guessLoanType,
  titleCase,
} from '../recurring-expenses/suggestions/recurring-suggestions.service';
import { FREQUENCY_DAYS } from '../recurring-expenses/suggestions/detect';
import {
  addDays,
  dueDatesAfter,
  monthlyEquivalent,
  ScheduleRule,
  toDateOnly,
} from '../recurring-expenses/schedule.util';
import { TransactionsService } from '../transactions/transactions.service';
import { ContactsService } from '../contacts/contacts.service';
import {
  debtPaymentCategoryKey,
  defaultCategoryId,
} from '../auth/default-categories';
import {
  AcceptSuggestionAsLoanInput,
  AddDebtChargeInput,
  CardPlanBalance,
  CreateDebtInput,
  Debt,
  MAX_ANNUAL_RATE,
  DebtPaymentSurplus,
  PersonalChargeTermsInput,
  RecordDebtPaymentInput,
  UpdateDebtChargeInput,
  UpdateLoanInput,
} from './dto/debt.dto';
import { DEBT_INCLUDE, DebtRow, DebtsService } from './debts.service';
import { LenderPaymentsService } from './lender-payments.service';
import { InstallmentsReversalService } from './installments-reversal.service';
import { CardInstallmentsService } from './card-installments.service';
import {
  addPlanToCardBalance,
  assertCardPlanBalance,
} from './card-plan-balance';
import {
  balanceOf,
  createMovement,
  defaultPurchaseDate,
  deleteDeposit,
  initialChargeId,
  isLoanContainer,
  isPaidByInstallments,
  isPurchaseFinancing,
  isScheduledByCharges,
  moveInitialAmountToCharge,
  paidInstallments,
  syncChargeHistory,
  syncChargeInstallments,
  syncDebtStatus,
  totalOwedOf,
} from './debt-ledger';
import { allocatePayment, LoanTermsError, resolveLoanTerms } from './loan-math';
import {
  defaultSchedule,
  installmentDays,
  onCutoffs,
  scheduleError,
  type ScheduleEntry,
} from './card-installments';
import { materializeCardSchedule } from './card-schedule';
import {
  defaultFirstMonth,
  onPaymentDay,
} from '@finnit/rules/charge-installments';
import type { CardTerms } from '../credit-cards/credit-card-cycle';
import { dayKey } from '../credit-cards/credit-card-cycle';
import { localToday } from '../../common/utils/local-date.util';
import { visibleCategoryWhere } from '../categories/category-scope';

type Tx = Prisma.TransactionClient;

/** Payments must add up to at most the amount owed (one cent of slack). */
const CENT = 0.01;

const cents = (amount: number) => Math.round(amount * 100) / 100;

/** A loan's repayment once its terms are known. */
interface ResolvedTerms {
  totalToRepay: number;
  installmentAmount: number | null;
}

/** A card purchase in installments, ready for `create`. */
interface CardPlan {
  input: CreateDebtInput;
  /** The installments typed by the user (null: on the card's cut-offs). */
  custom: ScheduleEntry[] | null;
  terms: CardTerms | null;
  purchaseDay: string;
}

const dateOfDay = (day: string) => new Date(`${day}T00:00:00.000Z`);

/** What `create` gets from an accepted recurring suggestion. */
interface FromSuggestion {
  /** Detected charges: they become paid installments with their movements. */
  history: PaidHistoryItem[];
  afterCreate: (tx: Tx) => Promise<void>;
  /** The suggestion's category, when the user has no Loan Payments one. */
  categoryId?: string;
}

/**
 * Loans (debts of kind loan with a loan type): terms, payment schedule (a
 * recurring expense linked to the debt), payments made before registering
 * them, charges that add to them, and payments made from an account.
 */
/** A debt payment's owner: its debt's user. */
const PAYMENT_OWNER_SQL = `SELECT d."userId" AS owner FROM "DebtPayment" p JOIN "Debt" d ON d."id" = p."debtId" WHERE p."id" = $1`;
/** A charge's owner: its debt's user. */
const CHARGE_OWNER_SQL = `SELECT d."userId" AS owner FROM "DebtCharge" c JOIN "Debt" d ON d."id" = c."debtId" WHERE c."id" = $1`;

@Injectable()
export class LoansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly debts: DebtsService,
    private readonly recurring: RecurringExpensesService,
    private readonly suggestions: RecurringSuggestionsService,
    private readonly transactions: TransactionsService,
    private readonly contacts: ContactsService,
    private readonly lenderPayments: LenderPaymentsService,
    private readonly reversals: InstallmentsReversalService,
    private readonly cardPlans: CardInstallmentsService,
  ) {}

  private readonly logger = new Logger(LoansService.name);

  async create(
    userId: string,
    input: CreateDebtInput,
    fromSuggestion?: FromSuggestion,
    /** Chosen by the device (offline): the new loan's id. */
    sync: { id?: string; clientWrittenAt?: Date } = {},
  ): Promise<Debt> {
    if (
      !input.mergeIntoDebtId &&
      (await claimClientId(this.prisma, 'Debt', sync.id, userId)) === 'exists'
    ) {
      return this.debts.findById(sync.id!, userId);
    }
    // A card plan without its charge on a manual card, put in the card's
    // balance (already in it, or added by an adjustment).
    const cardBalance = input.cardBalance ?? null;
    if (cardBalance) {
      if (input.mergeIntoDebtId || fromSuggestion) {
        throw new CardPlanBalanceError(
          "Only a new card purchase in installments goes in the card's balance",
        );
      }
      await assertCardPlanBalance(this.prisma, userId, input);
    }
    // "Agregar ahí": the new purchase or amount joins a loan already there.
    if (input.mergeIntoDebtId && !fromSuggestion) {
      return this.mergeInto(userId, input);
    }

    const loanType = input.loanType;
    // A personal loan's first amount: when it has to be paid.
    const initialTerms =
      loanType === LoanType.personal &&
      input.initialTerms &&
      !input.installmentAmount &&
      input.principal > 0
        ? input.initialTerms
        : undefined;
    if (initialTerms) this.checkInitialTerms(input, initialTerms);
    let card: CardPlan | null = null;
    if (loanType === LoanType.card_installments) {
      card = await this.cardInstallmentsInput(userId, input);
      input = card.input;
    }
    const name = input.name?.trim();
    if (!loanType) throw new ValidationError('The loan type is required');
    if (input.kind !== DebtKind.loan) {
      throw new ValidationError('Only loans have a loan type');
    }
    if (!name) throw new ValidationError('The name cannot be empty');
    this.assertPrincipal(input.principal, loanType);
    this.assertRate(input.interestRateAnnual);

    const fixedTerm = loanType !== LoanType.personal;
    const frequency = input.paymentFrequency;
    const firstPaymentDate = input.firstPaymentDate
      ? toDateOnly(new Date(input.firstPaymentDate))
      : undefined;
    if (fixedTerm) {
      if (!frequency || !firstPaymentDate) {
        throw new ValidationError(
          'The payment frequency and first payment date are required',
        );
      }
      if (!input.installmentsTotal || !input.interestMode) {
        throw new ValidationError(
          'The number of payments and how the interest is given are required',
        );
      }
    }

    const periodicFee = input.periodicFee ? cents(input.periodicFee) : 0;
    if (
      periodicFee > 0 &&
      (loanType !== LoanType.institutional ||
        input.interestMode !== LoanInterestMode.rate)
    ) {
      throw new ValidationError(
        'Only bank or lender loans given by their rate have a fee per payment',
      );
    }

    const terms = this.resolveTerms({
      principal: input.principal,
      installments: input.installmentsTotal,
      frequency: frequency ?? RecurringFrequency.monthly,
      interestMode: input.interestMode,
      interestRateAnnual: input.interestRateAnnual,
      includesVat: input.includesVat,
      totalToRepay: input.totalToRepay,
      installmentAmount: input.installmentAmount,
      periodicFee,
    });

    const isPurchase = loanType === LoanType.purchase_financing;
    const isCardInstallments = loanType === LoanType.card_installments;
    const startDate = input.startDate
      ? toDateOnly(new Date(input.startDate))
      : isPurchase && firstPaymentDate
        ? defaultPurchaseDate(firstPaymentDate)
        : undefined;
    if (
      (isPurchase || isCardInstallments) &&
      startDate &&
      firstPaymentDate &&
      startDate > firstPaymentDate
    ) {
      throw new ValidationError(
        'The purchase date must be before the first payment',
      );
    }

    // The payment schedule: fixed-term loans always, personal ones when
    // they have a frequency and a payment amount.
    const rule: ScheduleRule | null =
      frequency && firstPaymentDate && terms.installmentAmount
        ? { frequency, interval: 1, startDate: firstPaymentDate }
        : null;
    if (rule && input.installmentsTotal && !isPurchase) {
      const dates = dueDatesAfter(
        rule,
        addDays(firstPaymentDate!, -1),
        input.installmentsTotal,
      );
      rule.endDate = dates[dates.length - 1];
    }

    // Scheduled payments made before registering the loan. Detected charges
    // of a suggestion count as some of them (they have their movements).
    const detected = fromSuggestion?.history ?? [];
    const installmentsPaid = Math.max(
      input.installmentsPaid ?? 0,
      detected.length,
    );
    if (installmentsPaid > 0 && !rule) {
      throw new ValidationError(
        'Payments already made need a payment schedule; list them as historical payments instead',
      );
    }
    if (input.installmentsTotal && installmentsPaid > input.installmentsTotal) {
      throw new ValidationError(
        'Payments already made cannot exceed the number of payments',
      );
    }
    // A card purchase: the installments typed, or on the card's cut-offs.
    const cardSchedule = card
      ? (card.custom ??
        defaultSchedule(
          card.purchaseDay,
          input.installmentsTotal!,
          card.terms,
          terms.totalToRepay,
          terms.installmentAmount!,
        ))
      : null;
    const scheduledHistory = cardSchedule
      ? cardSchedule.slice(0, installmentsPaid).map((s) => ({
          dueDate: dateOfDay(s.day),
          amount: s.amount,
        }))
      : rule
        ? this.scheduledHistory(
            rule,
            terms,
            input.installmentsTotal ?? null,
            installmentsPaid - detected.length,
            detected,
          )
        : [];

    const explicit = (input.historicalPayments ?? []).map((p) => {
      if (!(p.amount > 0)) {
        throw new ValidationError('Historical payments must be greater than 0');
      }
      return { ...p, date: toDateOnly(new Date(p.date)) };
    });
    const paid =
      scheduledHistory.reduce((sum, p) => sum + p.amount, 0) +
      explicit.reduce((sum, p) => sum + p.amount, 0) +
      detected.reduce((sum, p) => sum + p.amount, 0);
    if (paid > terms.totalToRepay + CENT) {
      throw new DebtOverpaymentError(
        `Payments made (${cents(paid)}) exceed the amount to repay (${terms.totalToRepay})`,
      );
    }

    const openingFee = input.openingFee ? cents(input.openingFee) : 0;
    if (openingFee > 0 && loanType !== LoanType.institutional) {
      throw new ValidationError(
        'Only bank or lender loans have an opening fee',
      );
    }
    if (openingFee < 0 || (openingFee > 0 && openingFee >= input.principal)) {
      throw new ValidationError(
        'The opening fee must be less than the amount borrowed',
      );
    }

    // A personal loan may start at 0: its amounts are added one by one.
    const destination =
      input.principal > 0
        ? (input.destination ??
          (isPurchase ? DebtChargeDestination.purchase : undefined))
        : undefined;
    // Money already spent (e.g. an old loan) is only recorded as debt.
    const deposits =
      destination === DebtChargeDestination.deposit &&
      input.depositAddsToBalance !== false;
    if (deposits && !input.depositAccountId) {
      throw new ValidationError('Choose the account that received the money');
    }

    const paymentAccount = input.paymentAccountId
      ? await this.prisma.account.findFirst({
          where: { id: input.paymentAccountId, userId },
          select: { type: true, currency: true },
        })
      : null;
    if (input.paymentAccountId && !paymentAccount) {
      throw new NotFoundError('Payment account not found');
    }
    if (input.linkedAccountId) {
      const linked = await this.prisma.account.findFirst({
        where: { id: input.linkedAccountId, userId },
        select: { id: true },
      });
      if (!linked) throw new NotFoundError('Linked account not found');
    }

    const minPaymentAmount =
      input.minPaymentAmount ??
      (terms.installmentAmount && frequency
        ? monthlyEquivalent(terms.installmentAmount, frequency, 1)
        : undefined);

    const categoryId =
      input.categoryId ??
      (await this.paymentCategoryId(loanType)) ??
      fromSuggestion?.categoryId;
    const purposeCategoryId = await this.purposeCategoryId(
      userId,
      input.purposeCategoryId,
    );

    const lender = await this.lender(userId, loanType, {
      contactId: input.lenderContactId,
      name: input.lenderName,
    });
    // Debt names may repeat; the schedule's name must not.
    const scheduleName = rule
      ? await this.freeScheduleName(userId, name)
      : name;

    const writeDebt = async (tx: Tx) => {
      const debt = await tx.debt.create({
        data: {
          ...withClientId(sync.id),
          ...clientStamp(sync.clientWrittenAt),
          userId,
          name,
          description: input.description?.trim() || null,
          kind: DebtKind.loan,
          loanType,
          lenderName: lender.name,
          lenderContactId: lender.contactId,
          lendingMethod: input.lendingMethod,
          principal: input.principal,
          interestRateAnnual: input.interestRateAnnual,
          minPaymentAmount,
          startDate,
          dueDate: input.dueDate ?? rule?.endDate ?? undefined,
          linkedAccountId: input.linkedAccountId,
          paymentFrequency: frequency,
          installmentsTotal: input.installmentsTotal,
          installmentAmount: terms.installmentAmount,
          totalToRepay: terms.totalToRepay,
          interestMode: input.interestMode,
          includesVat: input.includesVat ?? false,
          openingFee: openingFee > 0 ? openingFee : null,
          periodicFee: periodicFee > 0 ? periodicFee : null,
          destination,
          depositAddsToBalance:
            destination !== DebtChargeDestination.deposit || deposits,
          purposeCategoryId,
          purchaseTransactionId: input.purchaseTransactionId ?? null,
          reversalTransactionId: isCardInstallments
            ? (input.reversalTransactionId ?? null)
            : null,
          cardBalanceFrom: cardBalance ? localToday() : null,
        },
      });

      if (deposits) {
        // The opening fee never reaches the account (not an expense).
        const deposit = await this.deposit(tx, userId, {
          accountId: input.depositAccountId!,
          amount: cents(input.principal - openingFee),
          date: startDate ?? toDateOnly(new Date()),
          description: name,
          countsAsIncome: input.depositCountsAsIncome ?? false,
        });
        await tx.debt.update({
          where: { id: debt.id },
          data: { disbursementTransactionId: deposit.id },
        });
      }

      const payments: Prisma.DebtPaymentCreateManyInput[] = [
        ...scheduledHistory.map((p) => ({
          debtId: debt.id,
          amount: p.amount,
          date: p.dueDate,
          isHistorical: true,
        })),
        ...detected.map((p) => ({
          debtId: debt.id,
          transactionId: p.transactionId,
          amount: p.amount,
          date: p.dueDate,
        })),
      ];
      for (const payment of explicit) {
        // With an account it counts in totals: a real expense movement.
        const movement = payment.accountId
          ? await createMovement(tx, {
              userId,
              accountId: payment.accountId,
              type: TransactionType.expense,
              amount: payment.amount,
              date: payment.date,
              description: name,
              categoryId: payment.categoryId ?? categoryId,
            })
          : null;
        if (payment.accountId && !movement) {
          throw new NotFoundError('Account not found');
        }
        payments.push({
          debtId: debt.id,
          transactionId: movement?.id ?? null,
          isHistorical: !movement,
          amount: payment.amount,
          date: payment.date,
        });
      }
      if (payments.length > 0) {
        await tx.debtPayment.createMany({ data: payments });
      }
      if (cardBalance === CardPlanBalance.add) {
        // What is left of the purchase joins the card's debt now.
        await addPlanToCardBalance(tx, {
          userId,
          accountId: input.linkedAccountId!,
          amount: terms.totalToRepay - paid,
          date: localToday(),
        });
      }
      await fromSuggestion?.afterCreate(tx);
      return debt;
    };

    let debtId: string | undefined;
    if (rule) {
      const history: PaidHistoryItem[] = [
        ...scheduledHistory.map((p) => ({
          transactionId: null,
          dueDate: p.dueDate,
          amount: p.amount,
          matchedBy: OccurrenceMatchSource.manual,
        })),
        ...detected,
      ];
      await this.recurring.createWithHistory(
        userId,
        {
          name: scheduleName,
          kind: isCardInstallments
            ? RecurringExpenseKind.installment
            : RecurringExpenseKind.loan,
          trackingMode:
            input.trackingMode ??
            (paymentAccount?.type === AccountType.credit ||
            paymentAccount?.type === AccountType.debit
              ? RecurringTrackingMode.automatic
              : RecurringTrackingMode.manual),
          frequency: rule.frequency,
          interval: 1,
          startDate: rule.startDate,
          endDate: rule.endDate ?? undefined,
          amount: terms.installmentAmount!,
          isVariableAmount: isPurchase,
          currency: paymentAccount?.currency ?? 'MXN',
          accountId: input.paymentAccountId,
          categoryId,
          merchantPattern: input.merchantPattern,
          // Purchase financing has no fixed count: every purchase adds some.
          installmentsTotal: isPurchase ? undefined : input.installmentsTotal,
          installmentsPaid: isPurchase ? 0 : installmentsPaid,
        },
        history,
        {
          syncFrom: this.syncFrom(rule, scheduledHistory, detected),
          afterCreate: async (tx, expense) => {
            const debt = await writeDebt(tx);
            debtId = debt.id;
            await tx.recurringExpense.update({
              where: { id: expense.id },
              data: { debtId: debt.id },
            });
          },
        },
      );
    } else {
      debtId = (await this.prisma.$transaction((tx) => writeDebt(tx))).id;
    }

    await this.prisma.$transaction(async (tx) => {
      // Purchase financing and personal loans keep their first amount as
      // one more charge (same balance and schedule).
      await moveInitialAmountToCharge(tx, debtId!);
      await syncDebtStatus(tx, debtId!);
      // The schedule was generated before the expense was linked to the
      // debt, so purchase financing gets its per-date amounts now.
      await this.recurring.resyncLoanOccurrences(tx, debtId!);
      if (cardSchedule) {
        await materializeCardSchedule(tx, debtId!, cardSchedule);
        await syncDebtStatus(tx, debtId!);
      }
      // In the card's balance: the card bills what is already due.
      if (cardBalance) {
        await this.cardPlans.billInstallments(tx, debtId!, localToday());
      }
    });
    if (initialTerms) {
      return this.applyInitialTerms(userId, debtId!, initialTerms);
    }
    if (isCardInstallments && !cardBalance) {
      await this.linkReversal(userId, debtId!, input);
    }
    return this.debts.findById(debtId!, userId);
  }

  /**
   * A new card purchase in installments: with the bank's reversal given,
   * its installments take their charges on the card; without one, the
   * reversal is linked when one credit clearly is it. Never fails the
   * creation.
   */
  private async linkReversal(
    userId: string,
    debtId: string,
    input: CreateDebtInput,
  ): Promise<void> {
    try {
      if (input.reversalTransactionId) {
        await this.reversals.linkInstallmentMovements(userId, debtId);
      } else {
        await this.reversals.linkFor(userId, debtId);
      }
    } catch (error) {
      this.logger.warn(
        `Linking the reversal of ${debtId} failed: ${(error as Error).message}`,
      );
    }
  }

  /** The first amount's terms, checked before anything is written. */
  private checkInitialTerms(
    input: CreateDebtInput,
    terms: PersonalChargeTermsInput,
  ) {
    const date = input.startDate ?? toDateOnly(new Date());
    const charge = this.personalTerms(
      { loanType: LoanType.personal },
      {
        ...terms,
        date,
        principal: input.principal,
        destination: DebtChargeDestination.deposit,
        lendingMethod: input.lendingMethod,
      },
    );
    this.assertRate(charge.interestRateAnnual);
    if (
      charge.firstPaymentDate &&
      toDateOnly(new Date(charge.firstPaymentDate)) < toDateOnly(new Date(date))
    ) {
      throw new ValidationError('The first payment cannot be before the date');
    }
    this.resolveTerms({
      principal: input.principal,
      installments: charge.installments,
      frequency: RecurringFrequency.monthly,
      interestMode: charge.installments
        ? (charge.interestMode ?? LoanInterestMode.total_amount)
        : undefined,
      interestRateAnnual: charge.interestRateAnnual,
      includesVat: charge.includesVat,
      totalToRepay:
        charge.totalToRepay ?? input.totalToRepay ?? input.principal,
      installmentAmount: charge.installmentAmount,
    });
  }

  /**
   * Gives a new personal loan's first amount (its initial charge) its
   * deadline or its installments, the same way editing it would.
   */
  private async applyInitialTerms(
    userId: string,
    debtId: string,
    terms: PersonalChargeTermsInput,
  ): Promise<Debt> {
    const charge = await this.prisma.debtCharge.findUnique({
      where: { id: initialChargeId(debtId) },
      include: { transaction: true },
    });
    if (!charge) return this.debts.findById(debtId, userId);
    return this.updateCharge(userId, charge.id, {
      date: charge.date,
      description: charge.description ?? undefined,
      principal: Number(charge.principal),
      totalToRepay: terms.totalToRepay ?? Number(charge.totalToRepay),
      destination: charge.destination,
      depositAccountId: charge.transaction?.accountId,
      depositCountsAsIncome: charge.transaction
        ? charge.transaction.type === TransactionType.income
        : undefined,
      depositAddsToBalance: charge.depositAddsToBalance,
      purposeCategoryId: charge.purposeCategoryId ?? undefined,
      lendingMethod: charge.lendingMethod ?? undefined,
      dueDate: terms.dueDate,
      installments: terms.installments,
      paymentDay: terms.paymentDay,
      firstPaymentDate: terms.firstPaymentDate,
      interestMode: terms.interestMode,
      interestRateAnnual: terms.interestRateAnnual,
      includesVat: terms.includesVat,
      installmentAmount: terms.installmentAmount,
    });
  }

  /** A recurring suggestion the user says pays a loan becomes that loan. */
  async acceptSuggestion(
    userId: string,
    fingerprint: string,
    input: AcceptSuggestionAsLoanInput,
  ): Promise<Debt> {
    const { suggestion, state, history } = await this.suggestions.prepare(
      userId,
      fingerprint,
    );
    if (!input.principal) {
      throw new ValidationError('The amount borrowed is required');
    }

    const frequency =
      input.paymentFrequency ??
      (suggestion.interval === 1
        ? suggestion.frequency
        : suggestion.frequency === RecurringFrequency.weekly &&
            suggestion.interval === 2
          ? RecurringFrequency.biweekly
          : null);
    if (!frequency) throw new ValidationError('Choose the payment frequency');

    const loanType =
      input.loanType ?? state?.aiLoanType ?? guessLoanType(suggestion.merchant);
    const interestMode =
      input.interestMode ??
      (loanType === LoanType.personal
        ? undefined
        : LoanInterestMode.installment_amount);
    const firstPaymentDate = input.firstPaymentDate ?? history[0].dueDate;
    if (
      (input.installmentsPaid ?? 0) > history.length &&
      !input.firstPaymentDate
    ) {
      throw new ValidationError(
        'Payments were made before the detected ones: give the first payment date',
      );
    }

    return this.create(
      userId,
      {
        ...input,
        kind: DebtKind.loan,
        principal: input.principal,
        name:
          input.name?.trim() || state?.aiName || titleCase(suggestion.merchant),
        lenderName:
          input.lenderName ??
          state?.aiLenderName ??
          titleCase(suggestion.merchant),
        loanType,
        paymentFrequency: frequency,
        interestMode,
        installmentAmount:
          input.installmentAmount ??
          (interestMode === LoanInterestMode.installment_amount ||
          loanType === LoanType.personal
            ? suggestion.amount
            : undefined),
        firstPaymentDate,
        paymentAccountId:
          input.paymentAccountId ?? suggestion.accountId ?? undefined,
        merchantPattern: input.merchantPattern ?? suggestion.merchant,
      },
      {
        history,
        categoryId: state?.aiCategoryId ?? suggestion.categoryId ?? undefined,
        afterCreate: (tx) =>
          this.suggestions.markAccepted(tx, userId, fingerprint),
      },
    );
  }

  /** Money added to a loan: another personal loan or a financed purchase. */
  async addCharge(
    userId: string,
    input: AddDebtChargeInput,
    /** Chosen by the device (offline): a retried push doesn't add it twice. */
    ids: { chargeId?: string } = {},
  ): Promise<Debt> {
    if (
      (await claimClientId(
        this.prisma,
        'DebtCharge',
        ids.chargeId,
        userId,
        CHARGE_OWNER_SQL,
      )) === 'exists'
    ) {
      return this.debts.findById(input.debtId, userId);
    }
    const debt = await this.prisma.debt.findFirst({
      where: { id: input.debtId, userId },
      include: DEBT_INCLUDE,
    });
    if (!debt) throw new NotFoundError('Debt not found');
    const charge = await this.chargeData(userId, debt, input);
    const scheduleName = await this.chargeScheduleName(userId, debt, charge);

    await this.prisma.$transaction(async (tx) => {
      const deposit = addsToBalance(input)
        ? await this.deposit(tx, userId, {
            accountId: input.depositAccountId!,
            amount: input.principal,
            date: charge.date,
            description: input.description?.trim() || debt.name,
            countsAsIncome: input.depositCountsAsIncome ?? false,
          })
        : null;
      const created = await tx.debtCharge.create({
        data: {
          ...withClientId(ids.chargeId),
          ...charge,
          debtId: debt.id,
          transactionId: deposit?.id,
        },
      });
      if (scheduleName) {
        await this.createChargeSchedule(tx, userId, debt, {
          name: scheduleName,
          startDate: this.firstPaymentDate(charge.date, charge),
        });
      }
      await syncChargeHistory(tx, created.id);
      await syncDebtStatus(tx, debt.id);
      await this.recurring.resyncLoanOccurrences(tx, debt.id);
    });

    return this.debts.findById(debt.id, userId);
  }

  /**
   * Edits money added to a loan. Its installments move with it, and its
   * deposit follows a new amount, date or account (or goes away when it
   * becomes a purchase).
   */
  async updateCharge(
    userId: string,
    id: string,
    input: UpdateDebtChargeInput,
  ): Promise<Debt> {
    const existing = await this.prisma.debtCharge.findFirst({
      where: { id, debt: { userId } },
      include: { transaction: true },
    });
    if (!existing) throw new NotFoundError('Charge not found');
    const debt = await this.prisma.debt.findFirstOrThrow({
      where: { id: existing.debtId },
      include: DEBT_INCLUDE,
    });
    const charge = await this.chargeData(userId, debt, input);

    const rule = await this.prisma.recurringExpense.findUnique({
      where: { debtId: debt.id },
    });
    const paid =
      debt.payments
        .filter((p) => p.chargeId !== id)
        .reduce((sum, p) => sum + Number(p.amount), 0) +
      paidInstallments(rule, charge).reduce((sum, p) => sum + p.amount, 0);
    const owed = cents(
      totalOwedOf(debt) - Number(existing.totalToRepay) + charge.totalToRepay,
    );
    if (paid > owed + CENT) {
      throw new DebtOverpaymentError(
        `Payments made (${cents(paid)}) exceed the new amount to repay (${owed})`,
      );
    }
    const scheduleName = await this.chargeScheduleName(userId, debt, charge);

    await this.prisma.$transaction(async (tx) => {
      const old = existing.transaction;
      const wantsDeposit = addsToBalance(input);
      const sameDeposit =
        old &&
        wantsDeposit &&
        old.accountId === input.depositAccountId &&
        Number(old.amount) === input.principal &&
        old.txnDate.getTime() === charge.date.getTime() &&
        (old.type === TransactionType.income) ===
          (input.depositCountsAsIncome ?? false);
      let transactionId = existing.transactionId;
      if (old && !sameDeposit) {
        await tx.debtCharge.update({
          where: { id },
          data: { transactionId: null },
        });
        await deleteDeposit(tx, old.id);
        transactionId = null;
      }
      if (wantsDeposit && !sameDeposit) {
        transactionId = (
          await this.deposit(tx, userId, {
            accountId: input.depositAccountId!,
            amount: input.principal,
            date: charge.date,
            description: input.description?.trim() || debt.name,
            countsAsIncome: input.depositCountsAsIncome ?? false,
          })
        ).id;
      }
      await tx.debtCharge.update({
        where: { id },
        data: { ...charge, transactionId },
      });
      if (scheduleName) {
        await this.createChargeSchedule(tx, userId, debt, {
          name: scheduleName,
          startDate: this.firstPaymentDate(charge.date, charge),
        });
      }
      // New terms: its open installments are worked out again (paid ones
      // stay; the user's changes to open ones go, the app warned).
      if (termsChanged(existing, charge)) {
        await syncChargeInstallments(tx, id, 'rebuild');
      }
      await syncChargeHistory(tx, id);
      await syncDebtStatus(tx, debt.id);
      await this.recurring.resyncLoanOccurrences(tx, debt.id);
    });

    return this.debts.findById(debt.id, userId);
  }

  /** Checks a charge and works out what it adds to the loan. */
  private async chargeData(
    userId: string,
    debt: DebtRow,
    rawInput: UpdateDebtChargeInput,
  ) {
    if (debt.kind !== DebtKind.loan) {
      throw new ValidationError('Only loans can get more money');
    }
    const input = this.personalTerms(debt, rawInput);
    if (!(input.principal > 0)) {
      throw new ValidationError('The amount must be greater than 0');
    }
    this.assertRate(input.interestRateAnnual);
    if (isPurchaseFinancing(debt) && !input.installments) {
      throw new ValidationError(
        'A financed purchase needs its number of payments',
      );
    }
    if (
      input.installments &&
      debt.loanType === LoanType.personal &&
      !isScheduledByCharges(debt)
    ) {
      throw new ValidationError(
        'This loan has a fixed payment: add the amount without its own payments',
      );
    }
    if (addsToBalance(input) && !input.depositAccountId) {
      throw new ValidationError('Choose the account that received the money');
    }
    const installmentsPaid = input.installmentsPaid ?? 0;
    if (installmentsPaid > 0 && !input.installments) {
      throw new ValidationError(
        'Payments already made need the number of payments',
      );
    }
    if (installmentsPaid > 0 && !isScheduledByCharges(debt)) {
      throw new ValidationError(
        'Only purchases on a schedule can have payments already made',
      );
    }
    if (input.installments && installmentsPaid > input.installments) {
      throw new ValidationError(
        'Payments already made cannot exceed the number of payments',
      );
    }

    const interestMode = input.installments
      ? (input.interestMode ?? LoanInterestMode.total_amount)
      : null;
    const terms = this.resolveTerms({
      principal: input.principal,
      installments: input.installments,
      frequency: debt.paymentFrequency ?? RecurringFrequency.monthly,
      interestMode: interestMode ?? undefined,
      interestRateAnnual: input.interestRateAnnual,
      includesVat: input.includesVat,
      totalToRepay: input.totalToRepay ?? input.principal,
      installmentAmount: input.installmentAmount,
    });
    const date = toDateOnly(new Date(input.date));
    // It may be due the same day (bought on a due date).
    if (
      input.firstPaymentDate &&
      toDateOnly(new Date(input.firstPaymentDate)) < date
    ) {
      throw new ValidationError('The first payment cannot be before the date');
    }
    return {
      date,
      description: input.description?.trim() || null,
      principal: input.principal,
      totalToRepay: terms.totalToRepay,
      installments: input.installments ?? null,
      installmentsPaid,
      // Its first due date may come later than the next one of the loan.
      firstPaymentDate:
        input.installments && input.firstPaymentDate
          ? toDateOnly(new Date(input.firstPaymentDate))
          : null,
      paymentDay: input.installments ? (input.paymentDay ?? null) : null,
      interestMode,
      interestRateAnnual:
        interestMode === LoanInterestMode.rate
          ? (input.interestRateAnnual ?? null)
          : null,
      includesVat:
        interestMode === LoanInterestMode.rate && (input.includesVat ?? false),
      destination: input.destination,
      depositAddsToBalance:
        input.destination !== DebtChargeDestination.deposit ||
        addsToBalance(input),
      purposeCategoryId: await this.purposeCategoryId(
        userId,
        input.purposeCategoryId,
      ),
      lendingMethod: input.lendingMethod ?? null,
    };
  }

  /**
   * A personal loan's "when to pay it": a deadline is one installment due
   * on it; at months on the card's payment day, the first one is that day
   * of the first month given (default: the month after the date). Other
   * loans take neither.
   */
  private personalTerms(
    debt: { loanType: LoanType | null },
    input: UpdateDebtChargeInput,
  ): UpdateDebtChargeInput {
    const personal = debt.loanType === LoanType.personal;
    if (!personal && (input.paymentDay || input.dueDate)) {
      throw new ValidationError(
        'Only personal loans have a deadline or a card payment day',
      );
    }
    if (input.dueDate && (input.installments ?? 1) > 1) {
      throw new ValidationError(
        'A deadline is one payment: give the installments a payment day instead',
      );
    }
    if (input.dueDate && input.paymentDay) {
      throw new ValidationError('Give a deadline or a payment day, not both');
    }
    // "A meses" is only for a purchase with the lender's credit card.
    const atMonths =
      personal &&
      !input.dueDate &&
      (Boolean(input.paymentDay) || (input.installments ?? 0) > 1);
    const method = input.lendingMethod ?? null;
    if (
      atMonths &&
      method !== LendingMethod.credit_card &&
      (Boolean(input.paymentDay) || method !== null)
    ) {
      throw new ValidationError(
        "Paying in months is only for purchases with the lender's credit card",
      );
    }
    if (input.dueDate) {
      const dueDate = toDateOnly(new Date(input.dueDate));
      if (dueDate < toDateOnly(new Date(input.date))) {
        throw new ValidationError('The deadline cannot be before the date');
      }
      return {
        ...input,
        installments: 1,
        firstPaymentDate: dueDate,
        paymentDay: undefined,
        interestMode: input.interestMode ?? LoanInterestMode.total_amount,
      };
    }
    if (input.paymentDay) {
      if (!input.installments) {
        throw new ValidationError('A payment day needs the number of payments');
      }
      const month = input.firstPaymentDate
        ? toDateOnly(new Date(input.firstPaymentDate))
        : defaultFirstMonth(toDateOnly(new Date(input.date)));
      return {
        ...input,
        firstPaymentDate: onPaymentDay(month, input.paymentDay),
      };
    }
    return input;
  }

  /**
   * A personal loan gets a monthly payment schedule with its first charge
   * paid in installments (its installments are what it asks for). The name
   * of that schedule, free among the user's recurring expenses, or null
   * when none is needed.
   */
  private async chargeScheduleName(
    userId: string,
    debt: DebtRow,
    charge: { installments: number | null },
  ): Promise<string | null> {
    if (debt.recurringExpense || !charge.installments) return null;
    if (debt.loanType !== LoanType.personal) return null;
    return this.freeScheduleName(userId, debt.name);
  }

  /** `name`, or `name (2)`, `name (3)`… free among the user's recurring expenses. */
  private async freeScheduleName(userId: string, name: string) {
    const taken = new Set(
      (
        await this.prisma.recurringExpense.findMany({
          where: { userId, name: { startsWith: name } },
          select: { name: true },
        })
      ).map((e) => e.name),
    );
    let free = name;
    for (let n = 2; taken.has(free); n++) free = `${name} (${n})`;
    return free;
  }

  /**
   * Loans of the same type with the same lender (institution ignoring
   * accents and case, or the same contact), still owed: where a new
   * purchase or amount could be added instead of a new loan.
   */
  async mergeCandidates(
    userId: string,
    input: {
      loanType: LoanType;
      lenderName?: string | null;
      lenderContactId?: string | null;
    },
  ): Promise<Debt[]> {
    if (!isLoanContainer({ loanType: input.loanType })) return [];
    const name = input.lenderName?.trim();
    if (!name && !input.lenderContactId) return [];
    const rows = name
      ? await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "Debt"
          WHERE "userId" = ${userId} AND "kind" = 'loan'
            AND "loanType"::text = ${input.loanType}
            AND "status" = 'active'
            AND lower(unaccent(trim("lenderName"))) = lower(unaccent(${name}))`
      : [];
    const ids = new Set(rows.map((r) => r.id));
    if (input.lenderContactId) {
      const byContact = await this.prisma.debt.findMany({
        where: {
          userId,
          kind: DebtKind.loan,
          loanType: input.loanType,
          status: DebtStatus.active,
          lenderContactId: input.lenderContactId,
        },
        select: { id: true },
      });
      byContact.forEach((d) => ids.add(d.id));
    }
    return Promise.all([...ids].map((id) => this.debts.findById(id, userId)));
  }

  /**
   * A new loan the user chose to add to one already registered ("Agregar
   * ahí"): its amount becomes one more purchase or amount of that loan.
   */
  private async mergeInto(userId: string, input: CreateDebtInput) {
    const target = await this.prisma.debt.findFirst({
      where: { id: input.mergeIntoDebtId!, userId, kind: DebtKind.loan },
      select: { id: true, loanType: true },
    });
    if (!target) throw new NotFoundError('Debt not found');
    if (!isLoanContainer(target) || target.loanType !== input.loanType) {
      throw new ValidationError('It can only join a loan of the same type');
    }
    const firstPaymentDate = input.firstPaymentDate
      ? toDateOnly(new Date(input.firstPaymentDate))
      : null;
    const date = input.startDate
      ? toDateOnly(new Date(input.startDate))
      : firstPaymentDate
        ? defaultPurchaseDate(firstPaymentDate)
        : toDateOnly(new Date());
    return this.addCharge(userId, {
      debtId: target.id,
      date,
      description: input.description?.trim() || input.name?.trim() || undefined,
      principal: input.principal,
      installments: input.installmentsTotal ?? undefined,
      installmentsPaid: input.installmentsPaid ?? undefined,
      interestMode: input.interestMode ?? undefined,
      interestRateAnnual: input.interestRateAnnual ?? undefined,
      includesVat: input.includesVat ?? undefined,
      totalToRepay: input.totalToRepay ?? undefined,
      installmentAmount: input.installmentAmount ?? undefined,
      destination:
        input.destination ??
        (target.loanType === LoanType.purchase_financing
          ? DebtChargeDestination.purchase
          : DebtChargeDestination.deposit),
      depositAccountId: input.depositAccountId ?? undefined,
      depositCountsAsIncome: input.depositCountsAsIncome ?? undefined,
      depositAddsToBalance: input.depositAddsToBalance ?? undefined,
      purposeCategoryId: input.purposeCategoryId ?? undefined,
      lendingMethod: input.lendingMethod ?? undefined,
      firstPaymentDate: firstPaymentDate ?? undefined,
    });
  }

  /** First due date of a new schedule: the one given, else a month after. */
  private firstPaymentDate(
    date: Date,
    input: { firstPaymentDate?: Date | null },
  ): Date {
    if (input.firstPaymentDate) {
      return toDateOnly(new Date(input.firstPaymentDate));
    }
    const monthly: ScheduleRule = {
      frequency: RecurringFrequency.monthly,
      interval: 1,
      startDate: date,
    };
    return dueDatesAfter(monthly, date, 1)[0];
  }

  /** The monthly schedule of a personal loan's installments. */
  private async createChargeSchedule(
    tx: Tx,
    userId: string,
    debt: DebtRow,
    schedule: { name: string; startDate: Date },
  ) {
    await tx.recurringExpense.create({
      data: {
        userId,
        name: schedule.name,
        kind: RecurringExpenseKind.loan,
        trackingMode: RecurringTrackingMode.manual,
        frequency: RecurringFrequency.monthly,
        interval: 1,
        startDate: schedule.startDate,
        // Each due date asks for its installments (set by the resync).
        amount: 0,
        isVariableAmount: true,
        currency: 'MXN',
        categoryId: await this.paymentCategoryId(debt.loanType),
        debtId: debt.id,
      },
    });
  }

  /** Moves an open scheduled payment of a loan to another day. */
  async reschedulePayment(
    userId: string,
    occurrenceId: string,
    dueDate: Date,
  ): Promise<Debt> {
    const { debtId } = await this.recurring.rescheduleOccurrence(
      userId,
      occurrenceId,
      new Date(dueDate),
    );
    if (!debtId) throw new NotFoundError('Debt not found');
    return this.debts.findById(debtId, userId);
  }

  async deleteCharge(userId: string, id: string): Promise<Debt> {
    const charge = await this.prisma.debtCharge.findFirst({
      where: { id, debt: { userId } },
    });
    if (!charge) throw new NotFoundError('Charge not found');

    await this.prisma.$transaction(async (tx) => {
      // Its installments paid before registering it go with it.
      await tx.debtPayment.deleteMany({ where: { chargeId: id } });
      await tx.debtCharge.delete({ where: { id } });
      if (charge.transactionId) await deleteDeposit(tx, charge.transactionId);
      await this.recurring.resyncLoanOccurrences(tx, charge.debtId);
      await syncDebtStatus(tx, charge.debtId);
    });

    return this.debts.findById(charge.debtId, userId);
  }

  /**
   * A new payment made from one of the user's accounts: the expense movement
   * (it counts in totals), the debt payment and its scheduled payment, in
   * one DB transaction.
   */
  async recordPayment(
    userId: string,
    input: RecordDebtPaymentInput,
    /** Chosen by the device (offline): the movement and the debt payment. */
    ids: {
      transactionId?: string;
      paymentId?: string;
      clientWrittenAt?: Date;
    } = {},
  ): Promise<Debt> {
    // A retried push: the payment (and its movement) were already made.
    if (
      (await claimClientId(
        this.prisma,
        'DebtPayment',
        ids.paymentId,
        userId,
        PAYMENT_OWNER_SQL,
      )) === 'exists'
    ) {
      return this.debts.findById(input.debtId, userId);
    }
    if (!(input.amount > 0)) {
      throw new ValidationError('The payment must be greater than 0');
    }
    const debt = await this.prisma.debt.findFirst({
      where: { id: input.debtId, userId },
      include: {
        ...DEBT_INCLUDE,
        recurringExpense: {
          select: { id: true, nextDueDate: true, categoryId: true },
        },
      },
    });
    if (!debt) throw new NotFoundError('Debt not found');
    if (isPaidByInstallments(debt)) {
      // A personal loan's payments go to its debts' installments: the
      // chosen scheduled payments' dates first, then oldest first.
      const chosen = [
        ...(input.occurrenceIds ?? []),
        ...(input.occurrenceId ? [input.occurrenceId] : []),
      ];
      const dates = chosen.length
        ? await this.prisma.recurringOccurrence.findMany({
            where: {
              id: { in: chosen },
              recurringExpense: { debtId: debt.id },
            },
            select: { dueDate: true, originalDueDate: true },
          })
        : [];
      if (dates.length !== new Set(chosen).size) {
        throw new NotFoundError('Scheduled payment not found');
      }
      await this.lenderPayments.record(
        userId,
        {
          debtId: debt.id,
          accountId: input.accountId,
          amount: input.amount,
          date: input.date,
          categoryId: input.categoryId,
          itemIds: [],
        },
        {
          transactionId: ids.transactionId,
          paymentIds: ids.paymentId ? { [debt.id]: ids.paymentId } : undefined,
          clientWrittenAt: ids.clientWrittenAt,
        },
        {
          fill: true,
          preferDates: dates.map((o) =>
            (o.originalDueDate ?? o.dueDate).getTime(),
          ),
        },
      );
      return this.debts.findById(debt.id, userId);
    }
    const balance = balanceOf(debt);
    if (input.amount > balance + CENT) {
      throw new DebtOverpaymentError(
        `Payment amount (${input.amount}) exceeds remaining debt balance (${balance})`,
      );
    }
    const account = await this.prisma.account.findFirst({
      where: { id: input.accountId, userId },
      select: { currency: true },
    });
    if (!account) throw new NotFoundError('Account not found');

    const date = toDateOnly(new Date(input.date));
    await this.transactions.create(
      userId,
      {
        accountId: input.accountId,
        categoryId:
          input.categoryId ??
          debt.recurringExpense?.categoryId ??
          (debt.kind === DebtKind.loan
            ? await this.paymentCategoryId(debt.loanType)
            : undefined),
        type: TransactionType.expense,
        amount: input.amount,
        currency: account.currency,
        txnDate: date,
        description: debt.name,
        merchantName: debt.lenderName ?? debt.name,
      },
      {
        id: ids.transactionId,
        clientWrittenAt: ids.clientWrittenAt,
        within: async (tx, created) => {
          const payment = await tx.debtPayment.create({
            data: {
              ...withClientId(ids.paymentId),
              debtId: debt.id,
              transactionId: created.id,
              amount: input.amount,
              date,
            },
          });
          if (input.occurrenceIds) {
            await this.allocate(tx, debt.id, payment.id, input);
          } else {
            await this.debts.payScheduled(
              tx,
              debt.id,
              created.id,
              date,
              input.occurrenceId,
            );
          }
          await syncDebtStatus(tx, debt.id);
        },
      },
    );

    return this.debts.findById(debt.id, userId);
  }

  /**
   * Splits a payment over the scheduled payments chosen (oldest first), and
   * with `surplus: next` over the following open ones. Each gets what it
   * covers (`paidAmount`); those covered in full are paid. What is left only
   * lowers the balance (a free payment, abono).
   */
  private async allocate(
    tx: Tx,
    debtId: string,
    paymentId: string,
    input: RecordDebtPaymentInput,
  ) {
    const ids = new Set(input.occurrenceIds ?? []);
    const open = await tx.recurringOccurrence.findMany({
      where: {
        recurringExpense: { debtId },
        status: { in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed] },
      },
      orderBy: { dueDate: 'asc' },
    });
    const byId = new Map(open.map((o) => [o.id, o]));
    if ([...ids].some((id) => !byId.has(id))) {
      throw new NotFoundError('Scheduled payment not found');
    }
    const row = (o: (typeof open)[number]) => ({
      id: o.id,
      due: cents(Number(o.expectedAmount) - Number(o.paidAmount)),
    });
    const { allocations } = allocatePayment(
      input.amount,
      open.filter((o) => ids.has(o.id)).map(row),
      open.filter((o) => !ids.has(o.id)).map(row),
      input.surplus === DebtPaymentSurplus.next ? 'next' : 'balance',
    );
    for (const part of allocations) {
      const occurrence = byId.get(part.id)!;
      await tx.debtPaymentAllocation.create({
        data: { paymentId, occurrenceId: part.id, amount: part.amount },
      });
      await tx.recurringOccurrence.update({
        where: { id: part.id },
        data: {
          paidAmount: cents(Number(occurrence.paidAmount) + part.amount),
        },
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
  }

  private assertRate(rate?: number | null) {
    if (rate != null && !(rate >= 0 && rate <= MAX_ANNUAL_RATE)) {
      throw new ValidationError(
        `The annual interest rate must be between 0 and ${MAX_ANNUAL_RATE}`,
      );
    }
  }

  /** Total to repay and payment amount from whichever value was given. */
  private resolveTerms(input: {
    principal: number;
    installments?: number | null;
    frequency: RecurringFrequency;
    interestMode?: LoanInterestMode | null;
    interestRateAnnual?: number | null;
    includesVat?: boolean | null;
    totalToRepay?: number | null;
    installmentAmount?: number | null;
    periodicFee?: number;
  }): ResolvedTerms {
    if (input.installments && input.interestMode) {
      try {
        const terms = resolveLoanTerms({
          mode: input.interestMode,
          principal: input.principal,
          installments: input.installments,
          frequency: input.frequency,
          annualRatePercent: input.interestRateAnnual ?? undefined,
          includesVat: input.includesVat ?? false,
          totalToRepay: input.totalToRepay ?? undefined,
          installmentAmount: input.installmentAmount ?? undefined,
          periodicFee: input.periodicFee,
        });
        return {
          totalToRepay: terms.totalToRepay,
          installmentAmount: terms.installmentAmount,
        };
      } catch (error) {
        if (error instanceof LoanTermsError) {
          throw new ValidationError(error.message);
        }
        throw error;
      }
    }
    const totalToRepay = cents(input.totalToRepay ?? input.principal);
    if (totalToRepay < input.principal) {
      throw new ValidationError(
        'The total to repay cannot be less than the principal',
      );
    }
    return {
      totalToRepay,
      installmentAmount: input.installmentAmount ?? null,
    };
  }

  /**
   * The first `count` scheduled payments, recorded as made before the loan
   * was registered. They must all fall before the detected charges.
   */
  private scheduledHistory(
    rule: ScheduleRule,
    terms: ResolvedTerms,
    installmentsTotal: number | null,
    count: number,
    detected: PaidHistoryItem[],
  ): { dueDate: Date; amount: number }[] {
    if (count <= 0) return [];
    const dates = dueDatesAfter(rule, addDays(rule.startDate, -1), count);
    const firstDetected = detected[0]?.dueDate;
    if (
      firstDetected &&
      dates.some((date) => date >= toDateOnly(firstDetected))
    ) {
      throw new ValidationError(
        'The first payment date is too late for the payments already made',
      );
    }
    const each = terms.installmentAmount!;
    // The last installment takes what the equal ones leave.
    const last =
      installmentsTotal !== null
        ? cents(terms.totalToRepay - each * (installmentsTotal - 1))
        : each;
    return dates.map((dueDate, i) => ({
      dueDate,
      amount:
        installmentsTotal !== null && i === installmentsTotal - 1 ? last : each,
    }));
  }

  /** Scheduled payments are generated after the last one already paid. */
  private syncFrom(
    rule: ScheduleRule,
    scheduled: { dueDate: Date }[],
    detected: PaidHistoryItem[],
  ): Date | undefined {
    const candidates: Date[] = [];
    const lastScheduled = scheduled[scheduled.length - 1];
    if (lastScheduled) {
      const [next] = dueDatesAfter(rule, lastScheduled.dueDate, 1);
      if (next) candidates.push(next);
    }
    const lastDetected = detected[detected.length - 1];
    if (lastDetected) {
      // Scheduled dates near the last charge are already paid by it.
      candidates.push(
        addDays(
          lastDetected.dueDate,
          Math.ceil(FREQUENCY_DAYS[rule.frequency] / 2),
        ),
      );
    }
    if (candidates.length === 0) return undefined;
    return new Date(Math.max(...candidates.map((d) => d.getTime())));
  }

  /** The borrowed money arriving in an account (not income unless asked). */
  /**
   * Edits a loan. A new amount, number of payments or fee recomputes the
   * terms the same way they were given (rate, total or payment amount),
   * reprices the open scheduled payments and moves the end of the
   * schedule; a new amount or opening fee also corrects the deposit.
   */
  async update(
    userId: string,
    id: string,
    input: UpdateLoanInput,
  ): Promise<Debt> {
    const debt = await this.prisma.debt.findFirst({
      where: { id, userId, kind: DebtKind.loan },
      include: {
        ...DEBT_INCLUDE,
        recurringExpense: true,
        disbursementTransaction: true,
      },
    });
    if (!debt) throw new NotFoundError('Debt not found');

    const name = input.name?.trim();
    if (input.name !== undefined && !name) {
      throw new ValidationError('The name cannot be empty');
    }
    // Purchase financing and personal loans: the amounts and terms are
    // their purchases' (edited one by one); here only the loan's own data.
    if (
      isLoanContainer(debt) &&
      (input.principal !== undefined ||
        input.installmentsTotal !== undefined ||
        input.startDate !== undefined ||
        input.description !== undefined ||
        input.openingFee !== undefined ||
        input.periodicFee !== undefined ||
        input.lendingMethod !== undefined ||
        input.purposeCategoryId !== undefined ||
        input.depositAddsToBalance !== undefined)
    ) {
      throw new ValidationError(
        'Edit the amounts of this loan in its purchases or amounts',
      );
    }

    const institutional = debt.loanType === LoanType.institutional;
    const byRate = debt.interestMode === LoanInterestMode.rate;
    // Their payments follow their charges, not the terms.
    const byCharges = isScheduledByCharges(debt);
    const principal = input.principal ?? Number(debt.principal);
    if (input.principal !== undefined) {
      this.assertPrincipal(input.principal, debt.loanType);
    }
    const installments = input.installmentsTotal ?? debt.installmentsTotal;
    if (input.installmentsTotal !== undefined && !debt.interestMode) {
      throw new ValidationError(
        'Only fixed-term loans have a number of payments',
      );
    }
    const openingFee = cents(input.openingFee ?? Number(debt.openingFee ?? 0));
    if (input.openingFee && !institutional) {
      throw new ValidationError(
        'Only bank or lender loans have an opening fee',
      );
    }
    if (openingFee > 0 && openingFee >= principal) {
      throw new ValidationError(
        'The opening fee must be less than the amount borrowed',
      );
    }
    const periodicFee = cents(
      input.periodicFee ?? Number(debt.periodicFee ?? 0),
    );
    if (input.periodicFee && !(institutional && byRate)) {
      throw new ValidationError(
        'Only bank or lender loans given by their rate have a fee per payment',
      );
    }
    const purposeCategoryId =
      input.purposeCategoryId !== undefined
        ? await this.purposeCategoryId(userId, input.purposeCategoryId)
        : undefined;
    const lender =
      input.lenderContactId !== undefined || input.lenderName !== undefined
        ? await this.lender(userId, debt.loanType, {
            contactId: input.lenderContactId,
            name: input.lenderName,
          })
        : null;

    // Terms again, from what defined them, when something they use changed.
    // A card purchase changes its installments one by one
    // (updateCardInstallment); its price is only informative here.
    const cardPurchase = debt.loanType === LoanType.card_installments;
    if (
      cardPurchase &&
      input.installmentsTotal !== undefined &&
      input.installmentsTotal !== debt.installmentsTotal
    ) {
      throw new ValidationError(
        'A purchase in installments keeps its number of installments',
      );
    }
    const termsChanged =
      !cardPurchase &&
      ((input.principal !== undefined &&
        input.principal !== Number(debt.principal)) ||
        (input.installmentsTotal !== undefined &&
          input.installmentsTotal !== debt.installmentsTotal) ||
        (input.periodicFee !== undefined &&
          periodicFee !== Number(debt.periodicFee ?? 0)));
    const terms = termsChanged
      ? this.resolveTerms({
          principal,
          installments,
          frequency: debt.paymentFrequency ?? RecurringFrequency.monthly,
          interestMode: debt.interestMode,
          interestRateAnnual:
            debt.interestRateAnnual === null
              ? null
              : Number(debt.interestRateAnnual),
          includesVat: debt.includesVat,
          totalToRepay:
            // A card purchase without interest is its price, split.
            debt.loanType === LoanType.card_installments &&
            Number(debt.totalToRepay) === Number(debt.principal)
              ? principal
              : debt.interestMode === LoanInterestMode.total_amount ||
                  !debt.interestMode
                ? Number(debt.totalToRepay ?? principal)
                : null,
          // Ignored in rate and total modes; a personal loan keeps its payment.
          installmentAmount:
            debt.installmentAmount === null
              ? null
              : Number(debt.installmentAmount),
          periodicFee: periodicFee > 0 ? periodicFee : undefined,
        })
      : null;
    if (terms) {
      const paid = debt.payments.reduce((s, p) => s + Number(p.amount), 0);
      const owed =
        terms.totalToRepay +
        (totalOwedOf(debt) - Number(debt.totalToRepay ?? debt.principal));
      if (paid > owed + CENT) {
        throw new DebtOverpaymentError(
          `Payments made (${cents(paid)}) exceed the new amount to repay (${cents(owed)})`,
        );
      }
    }

    const expense = debt.recurringExpense;
    if (
      expense &&
      installments &&
      !byCharges &&
      expense.installmentsPaid > installments
    ) {
      throw new ValidationError(
        'The number of payments cannot be less than the payments already made',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Money already spent: the deposit leaves its account.
      const removeDeposit =
        input.depositAddsToBalance === false && debt.disbursementTransaction;
      if (removeDeposit) {
        await tx.debt.update({
          where: { id },
          data: {
            disbursementTransactionId: null,
            depositAddsToBalance: false,
          },
        });
        await deleteDeposit(tx, removeDeposit.id);
      }
      // The deposit is what reached the account: principal − opening fee.
      const deposit = removeDeposit ? null : debt.disbursementTransaction;
      const depositDelta = cents(
        principal -
          openingFee -
          (Number(debt.principal) - Number(debt.openingFee ?? 0)),
      );
      if (deposit && depositDelta !== 0) {
        const amount = cents(Number(deposit.amount) + depositDelta);
        await tx.transaction.update({
          where: { id: deposit.id },
          data: { amount, balanceEffect: amount },
        });
        await moveBalance(
          tx,
          deposit.accountId,
          appliedEffect(depositDelta, deposit.isPending),
        );
      }

      await tx.debt.update({
        where: { id },
        data: {
          ...(name && { name }),
          ...(input.description !== undefined && {
            description: input.description?.trim() || null,
          }),
          ...(lender && {
            lenderName: lender.name,
            lenderContactId: lender.contactId,
          }),
          ...(input.startDate !== undefined && {
            startDate: input.startDate
              ? toDateOnly(new Date(input.startDate))
              : null,
          }),
          ...(input.lendingMethod !== undefined && {
            lendingMethod: input.lendingMethod,
          }),
          ...(purposeCategoryId !== undefined && { purposeCategoryId }),
          ...(input.openingFee !== undefined && {
            openingFee: openingFee > 0 ? openingFee : null,
          }),
          ...(input.periodicFee !== undefined && {
            periodicFee: periodicFee > 0 ? periodicFee : null,
          }),
          principal,
          ...(terms && {
            installmentsTotal: installments,
            // A personal loan without interest owes its principal (null).
            totalToRepay:
              !debt.interestMode && debt.totalToRepay === null
                ? null
                : terms.totalToRepay,
            installmentAmount: terms.installmentAmount,
            ...(terms.installmentAmount &&
              debt.paymentFrequency && {
                minPaymentAmount: monthlyEquivalent(
                  terms.installmentAmount,
                  debt.paymentFrequency,
                  1,
                ),
              }),
          }),
        },
      });

      if (expense && terms && !byCharges) {
        const amount = terms.installmentAmount ?? Number(expense.amount);
        const endDate =
          installments && debt.interestMode
            ? dueDatesAfter(
                expense,
                addDays(expense.startDate, -1),
                installments,
              ).at(-1)
            : undefined;
        await tx.recurringExpense.update({
          where: { id: expense.id },
          data: {
            amount,
            ...(endDate && {
              endDate,
              installmentsTotal: installments,
              active: expense.installmentsPaid < installments!,
            }),
          },
        });
        if (endDate) {
          await tx.recurringOccurrence.deleteMany({
            where: {
              recurringExpenseId: expense.id,
              status: OccurrenceStatus.upcoming,
              dueDate: { gt: endDate },
            },
          });
        }
        await tx.recurringOccurrence.updateMany({
          where: {
            recurringExpenseId: expense.id,
            status: OccurrenceStatus.upcoming,
          },
          data: { expectedAmount: amount },
        });
        // Payments made before registering it were assumed from the terms
        // (paid occurrences without a movement): they follow the new ones.
        const assumed = await tx.recurringOccurrence.findMany({
          where: {
            recurringExpenseId: expense.id,
            status: OccurrenceStatus.paid,
            transactionId: null,
          },
          select: { id: true, dueDate: true },
        });
        if (assumed.length > 0) {
          await tx.recurringOccurrence.updateMany({
            where: { id: { in: assumed.map((o) => o.id) } },
            data: { expectedAmount: amount },
          });
          await tx.debtPayment.updateMany({
            where: {
              debtId: id,
              isHistorical: true,
              transactionId: null,
              date: { in: assumed.map((o) => o.dueDate) },
            },
            data: { amount },
          });
          const after = await tx.debt.findUniqueOrThrow({
            where: { id },
            include: DEBT_INCLUDE,
          });
          const paid = after.payments.reduce((s, p) => s + Number(p.amount), 0);
          if (paid > totalOwedOf(after) + CENT) {
            throw new DebtOverpaymentError(
              `Payments made (${cents(paid)}) exceed the new amount to repay (${cents(totalOwedOf(after))})`,
            );
          }
        }
      }
      await syncDebtStatus(tx, id);
      if (byCharges && terms) {
        await this.recurring.resyncLoanOccurrences(tx, id);
      }
    });
    if (expense && terms && !byCharges && expense.active) {
      // A longer loan gets its new due dates within the usual window.
      const fresh = await this.prisma.recurringExpense.findUnique({
        where: { id: expense.id },
      });
      if (fresh?.active) await this.recurring.syncOccurrences(fresh);
    }
    return this.debts.findById(id, userId);
  }

  /**
   * Who lent it. Personal loans point at a contact: the one given, or one
   * named after `name` (created if needed). Other loans keep a plain name.
   */
  private async lender(
    userId: string,
    loanType: LoanType | null,
    given: { contactId?: string | null; name?: string | null },
  ): Promise<{ name: string | null; contactId: string | null }> {
    if (given.contactId) {
      if (loanType !== LoanType.personal) {
        throw new ValidationError('Only personal loans have a lender contact');
      }
      const contact = await this.contacts.findById(
        this.prisma,
        userId,
        given.contactId,
      );
      return { name: contact.name, contactId: contact.id };
    }
    const name = given.name?.trim() || null;
    if (name && loanType === LoanType.personal) {
      const contact = await this.contacts.findOrCreate(
        this.prisma,
        userId,
        name,
      );
      return { name: contact.name, contactId: contact.id };
    }
    return { name, contactId: null };
  }

  /**
   * What was lent at first: more than 0, except personal loans, which may
   * start at 0 and get each amount added later.
   */
  private assertPrincipal(principal: number, loanType: LoanType | null) {
    const personal = loanType === LoanType.personal;
    if (!(personal ? principal >= 0 : principal > 0)) {
      throw new ValidationError(
        personal
          ? 'The amount borrowed cannot be negative'
          : 'The principal must be greater than 0',
      );
    }
  }

  /** Loan Payments, or Installment Payments for purchases in installments. */
  private paymentCategoryId(
    loanType: LoanType | null,
  ): Promise<string | undefined> {
    return defaultCategoryId(
      this.prisma,
      debtPaymentCategoryKey(
        loanType === LoanType.purchase_financing ||
          loanType === LoanType.card_installments
          ? 'installment'
          : 'loan',
      ),
    );
  }

  /**
   * A purchase on a credit card in monthly installments, as a fixed-term
   * loan: the card pays it (and is the linked account), the installments
   * fall on the card's cut-offs from the purchase date, without interest
   * unless given, and the installments already billed are worked out when
   * not given. The purchase's expense, when given, must be on that card.
   */
  private async cardInstallmentsInput(
    userId: string,
    input: CreateDebtInput,
  ): Promise<CardPlan> {
    if (!input.linkedAccountId) {
      throw new ValidationError('Choose the credit card of the purchase');
    }
    const card = await this.prisma.account.findFirst({
      where: { id: input.linkedAccountId, userId },
      select: {
        id: true,
        type: true,
        creditCardTerms: {
          select: { statementDay: true, paymentDueDay: true },
        },
      },
    });
    if (!card) throw new NotFoundError('Linked account not found');
    if (card.type !== AccountType.credit) {
      throw new ValidationError('Purchases in installments need a credit card');
    }
    if (!input.startDate) {
      throw new ValidationError('The purchase date is required');
    }
    const count = input.installmentsTotal;
    if (!count || count < 1) {
      throw new ValidationError('The number of months is required');
    }

    let merchantPattern = input.merchantPattern;
    if (input.reversalTransactionId) {
      // The bank's credit that reversed the purchase (paso a meses).
      const credit = await this.reversals.credit(
        userId,
        input.reversalTransactionId,
      );
      if (credit.accountId !== card.id) {
        throw new ValidationError(
          "The reversal must be a credit on the purchase's card",
        );
      }
      if (credit.debtReversal) {
        throw new LinkConflictError(
          'movementAlreadyLinked',
          'This credit is already the reversal of another purchase',
        );
      }
    }
    if (input.purchaseTransactionId) {
      const purchase = await this.purchaseExpense(
        userId,
        card.id,
        input.purchaseTransactionId,
      );
      merchantPattern ??= purchase.merchantName ?? undefined;
    }

    const terms = card.creditCardTerms ?? null;
    const purchaseDay = dayKey(toDateOnly(new Date(input.startDate)));
    // Typed days go to the cut-offs that bill them (a payment due date
    // means the cut-off before it).
    const custom = input.installmentSchedule?.length
      ? onCutoffs(
          input.installmentSchedule.map((s) => ({
            day: dayKey(toDateOnly(new Date(s.dueDate))),
            amount: cents(s.amount),
          })),
          terms,
        )
      : null;
    if (custom) {
      if (custom.length !== count) {
        throw new ValidationError(
          'The installments must be as many as the months',
        );
      }
      if (scheduleError(custom, purchaseDay)) {
        throw new ValidationError(
          'Installments go after the purchase, one per day, each above 0',
        );
      }
      const total = cents(custom.reduce((sum, s) => sum + s.amount, 0));
      if (total < input.principal - CENT) {
        throw new ValidationError('The installments do not cover the purchase');
      }
    }
    const days = custom
      ? custom.map((s) => s.day)
      : installmentDays(purchaseDay, count, terms);
    // Typed installments define what is repaid (their sum).
    const interestMode = custom
      ? LoanInterestMode.total_amount
      : (input.interestMode ?? LoanInterestMode.total_amount);
    const today = dayKey(localToday());
    const prepared: CreateDebtInput = {
      ...input,
      kind: DebtKind.loan,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: new Date(`${days[0]}T00:00:00.000Z`),
      interestMode,
      // Without interest it is the price split in equal installments.
      totalToRepay: custom
        ? cents(custom.reduce((sum, s) => sum + s.amount, 0))
        : interestMode === LoanInterestMode.total_amount
          ? (input.totalToRepay ?? input.principal)
          : input.totalToRepay,
      // With the bank's reversal, each installment is paid by its charge.
      installmentsPaid:
        input.installmentsPaid ??
        (input.reversalTransactionId
          ? 0
          : days.filter((d) => d <= today).length),
      paymentAccountId: card.id,
      trackingMode: input.trackingMode ?? RecurringTrackingMode.automatic,
      destination: DebtChargeDestination.purchase,
      openingFee: undefined,
      periodicFee: undefined,
      merchantPattern,
    };
    return { input: prepared, custom, terms, purchaseDay };
  }

  /** An expense of the user on `cardId` not already the purchase of a debt. */
  private async purchaseExpense(
    userId: string,
    cardId: string,
    transactionId: string,
    exceptDebtId?: string,
  ) {
    const purchase = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      select: {
        id: true,
        accountId: true,
        type: true,
        merchantName: true,
        debtPurchase: { select: { id: true } },
      },
    });
    if (!purchase) throw new NotFoundError('Transaction not found');
    if (
      purchase.accountId !== cardId ||
      purchase.type !== TransactionType.expense
    ) {
      throw new ValidationError(
        'The purchase must be an expense on the same card',
      );
    }
    if (purchase.debtPurchase && purchase.debtPurchase.id !== exceptDebtId) {
      throw new LinkConflictError(
        'movementAlreadyLinked',
        'This expense is already the purchase of another plan',
      );
    }
    return purchase;
  }

  /** What the money was for: one of the user's categories (informative). */
  private async purposeCategoryId(
    userId: string,
    id: string | undefined | null,
  ): Promise<string | null> {
    if (!id) return null;
    const category = await this.prisma.category.findFirst({
      where: { id, ...visibleCategoryWhere(userId) },
      select: { id: true },
    });
    if (!category) throw new NotFoundError('Category not found');
    return category.id;
  }

  private async deposit(
    tx: Tx,
    userId: string,
    input: {
      accountId: string;
      amount: number;
      date: Date;
      description: string;
      countsAsIncome: boolean;
    },
  ) {
    const movement = await createMovement(tx, {
      userId,
      accountId: input.accountId,
      type: input.countsAsIncome
        ? TransactionType.income
        : TransactionType.adjustment,
      amount: input.amount,
      date: input.date,
      description: input.description,
    });
    if (!movement) throw new NotFoundError('Deposit account not found');
    return movement;
  }
}

/** A charge whose money goes into an account (and raises its balance). */
function addsToBalance(input: {
  destination: DebtChargeDestination;
  depositAddsToBalance?: boolean;
}): boolean {
  return (
    input.destination === DebtChargeDestination.deposit &&
    input.depositAddsToBalance !== false
  );
}

/** Whether a charge's edit changes when or how much its installments are. */
function termsChanged(
  before: {
    date: Date;
    totalToRepay: { toString(): string };
    installments: number | null;
    installmentsPaid: number;
    firstPaymentDate: Date | null;
    paymentDay: number | null;
  },
  after: {
    date: Date;
    totalToRepay: number;
    installments: number | null;
    installmentsPaid: number;
    firstPaymentDate: Date | null;
    paymentDay: number | null;
  },
): boolean {
  return (
    before.date.getTime() !== after.date.getTime() ||
    before.paymentDay !== after.paymentDay ||
    Number(before.totalToRepay) !== after.totalToRepay ||
    before.installments !== after.installments ||
    before.installmentsPaid !== after.installmentsPaid ||
    (before.firstPaymentDate?.getTime() ?? null) !==
      (after.firstPaymentDate?.getTime() ?? null)
  );
}
