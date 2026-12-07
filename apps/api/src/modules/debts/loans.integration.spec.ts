// Loan flows against a real, throwaway database (migrated with
// `prisma migrate deploy`). Skipped unless LOANS_TEST_DATABASE_URL is set:
//   LOANS_TEST_DATABASE_URL=postgresql://…/finnit_loans_check pnpm jest loans.integration
import { Test, TestingModule } from '@nestjs/testing';
import { on } from '../../common/testing/on-day';
import {
  AccountType,
  DebtChargeDestination,
  DebtKind,
  LoanInterestMode,
  LendingMethod,
  LoanType,
  OccurrenceStatus,
  RecurringFrequency,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { DebtsService } from './debts.service';
import { LoansService } from './loans.service';
import { LoanTrackingService } from './loan-tracking.service';
import { LoanLinksService } from './loan-links.service';
import { CardInstallmentsService } from './card-installments.service';
import { ChargeScheduleService } from './charge-schedule.service';
import { LenderPaymentsService } from './lender-payments.service';
import { InstallmentsReversalService } from './installments-reversal.service';
import { LoanRemindersService } from './loan-reminders.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ChargeSettleMode } from './dto/debt.dto';
import { billedInstallments } from './card-installments';
import { DebtInsightsService } from './debt-insights.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { RecurringSuggestionsService } from '../recurring-expenses/suggestions/recurring-suggestions.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ContactsService } from '../contacts/contacts.service';
import { AiModelsService } from '../ai/ai-models.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import { MerchantRulesService } from '../categorization/merchant-rules.service';
import {
  ConflictError,
  DebtOverpaymentError,
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { syncCategoryCatalog } from '../auth/default-categories';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** The amount added after creating a loan (not its first one, 'initial-…'). */
const extra = <T extends { id: string }>(debt: { charges: T[] }) =>
  debt.charges.find((c) => !c.id.startsWith('initial-'))!;
/** A container's first amount: purchase financing and personal loans. */
const initial = <T extends { id: string }>(debt: {
  id: string;
  charges: T[];
}) => debt.charges.find((c) => c.id === `initial-${debt.id}`)!;
const iso = (date: Date) => date.toISOString().slice(0, 10);

const DATABASE_URL = process.env.LOANS_TEST_DATABASE_URL;

(DATABASE_URL ? describe : describe.skip)('loans (integration)', () => {
  let prisma: PrismaService;
  let loans: LoansService;
  let tracking: LoanTrackingService;
  let links: LoanLinksService;
  let cardInstallments: CardInstallmentsService;
  let chargeSchedule: ChargeScheduleService;
  let insights: DebtInsightsService;
  let debts: DebtsService;
  let recurring: RecurringExpensesService;
  let suggestions: RecurringSuggestionsService;
  let userId: string;
  let debitId: string;
  const ai = { extractFromText: jest.fn() };
  let moduleRef: TestingModule;

  beforeAll(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    moduleRef = await Test.createTestingModule({
      providers: [
        PrismaService,
        DebtsService,
        LoansService,
        LoanTrackingService,
        LoanLinksService,
        CardInstallmentsService,
        ChargeScheduleService,
        DebtInsightsService,
        RecurringExpensesService,
        RecurringSuggestionsService,
        TransactionsService,
        ContactsService,
        LenderPaymentsService,
        InstallmentsReversalService,
        LoanRemindersService,
        NotificationsService,
        { provide: AiModelsService, useValue: ai },
        { provide: S3StorageService, useValue: {} },
        {
          provide: MerchantAliasesService,
          useValue: { applyTo: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: MerchantRulesService,
          useValue: {
            match: jest.fn().mockResolvedValue(new Map()),
            categoryFor: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();
    const module = moduleRef;
    prisma = module.get(PrismaService);
    await prisma.$connect();
    loans = module.get(LoansService);
    tracking = module.get(LoanTrackingService);
    links = module.get(LoanLinksService);
    cardInstallments = module.get(CardInstallmentsService);
    chargeSchedule = module.get(ChargeScheduleService);
    insights = module.get(DebtInsightsService);
    debts = module.get(DebtsService);
    recurring = module.get(RecurringExpensesService);
    suggestions = module.get(RecurringSuggestionsService);

    const user = await prisma.user.create({
      data: { name: 'Loan check', email: `loans-${Date.now()}@test.local` },
    });
    userId = user.id;
    const account = await prisma.account.create({
      data: {
        userId,
        type: AccountType.debit,
        name: 'Débito',
        currency: 'MXN',
        balanceCurrent: 50_000,
      },
    });
    debitId = account.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const balance = async () =>
    Number(
      (await prisma.account.findUniqueOrThrow({ where: { id: debitId } }))
        .balanceCurrent,
    );
  const expenses = () =>
    prisma.transaction.count({
      where: {
        userId,
        type: TransactionType.expense,
        source: TransactionSource.manual,
      },
    });

  it('institutional loan: terms, deposit, historical payments, schedule, payment from an account', async () => {
    const debt = await loans.create(userId, {
      name: 'YoTePresto',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      lenderName: 'YoTePresto',
      principal: 20_000,
      interestRateAnnual: 40,
      includesVat: true,
      interestMode: LoanInterestMode.rate,
      paymentFrequency: RecurringFrequency.monthly,
      installmentsTotal: 12,
      firstPaymentDate: d('2026-06-15'),
      startDate: d('2026-05-15'),
      installmentsPaid: 4,
      paymentAccountId: debitId,
      destination: DebtChargeDestination.deposit,
      depositAccountId: debitId,
      openingFee: 1_160,
    });

    expect(debt.openingFee).toBe(1_160);
    expect(debt.totalToRepay).toBeGreaterThan(20_000);
    expect(debt.installmentAmount! * 12).toBeCloseTo(debt.totalToRepay!, 0);
    expect(debt.payments).toHaveLength(4);
    expect(debt.payments.every((p) => p.isHistorical && !p.transactionId)).toBe(
      true,
    );
    expect(debt.historicalPaid).toBeCloseTo(debt.installmentAmount! * 4, 2);
    expect(debt.remainingBalance).toBeCloseTo(
      debt.totalToRepay! - debt.historicalPaid,
      2,
    );
    expect(debt.dueDate && iso(debt.dueDate)).toBe('2027-05-15');
    // The deposit is no income and no expense, but it adds to the account:
    // what was borrowed minus the opening fee.
    expect(await balance()).toBe(70_000 - 1_160);
    expect(await expenses()).toBe(0);
    const deposit = await prisma.transaction.findUniqueOrThrow({
      where: { id: debt.disbursementTransactionId! },
    });
    expect(deposit.type).toBe(TransactionType.adjustment);

    const occurrences = await prisma.recurringOccurrence.findMany({
      where: { recurringExpense: { debtId: debt.id } },
      orderBy: { dueDate: 'asc' },
    });
    expect(
      occurrences.slice(0, 4).map((o) => [iso(o.dueDate), o.status]),
    ).toEqual([
      ['2026-06-15', OccurrenceStatus.paid],
      ['2026-07-15', OccurrenceStatus.paid],
      ['2026-08-15', OccurrenceStatus.paid],
      ['2026-09-15', OccurrenceStatus.paid],
    ]);
    expect(iso(occurrences[4].dueDate)).toBe('2026-10-15');
    expect(occurrences[4].status).toBe(OccurrenceStatus.upcoming);

    // A new payment from the debit account counts as an expense and pays October.
    const paid = await loans.recordPayment(userId, {
      debtId: debt.id,
      accountId: debitId,
      amount: debt.installmentAmount!,
      date: d('2026-10-15'),
    });
    expect(paid.payments).toHaveLength(5);
    expect(await expenses()).toBe(1);
    expect(await balance()).toBeCloseTo(
      70_000 - 1_160 - debt.installmentAmount!,
      2,
    );
    const october = await prisma.recurringOccurrence.findUniqueOrThrow({
      where: { id: occurrences[4].id },
    });
    expect(october.status).toBe(OccurrenceStatus.paid);
    const expense = await prisma.recurringExpense.findUniqueOrThrow({
      where: { debtId: debt.id },
    });
    expect(expense.installmentsPaid).toBe(5);

    // Reopening the scheduled payment unlinks its debt payment.
    await recurring.reopenOccurrence(october.id, userId);
    const reopened = await debts.findById(debt.id, userId);
    expect(reopened.payments).toHaveLength(4);
    expect(
      (
        await prisma.recurringExpense.findUniqueOrThrow({
          where: { debtId: debt.id },
        })
      ).installmentsPaid,
    ).toBe(4);

    // Marking it paid without a movement is refused for loans.
    await expect(
      recurring.markOccurrencePaid(october.id, userId),
    ).rejects.toThrow('movement');
  });

  it('personal loan: historical payments (counted or not), charges that grow it, paid off', async () => {
    const start = await balance();
    const debt = await loans.create(userId, {
      name: 'Préstamo de mamá',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Mamá',
      principal: 10_000,
      historicalPayments: [
        { amount: 1_000, date: d('2026-08-01') },
        { amount: 2_000, date: d('2026-09-01'), accountId: debitId },
      ],
    });
    expect(debt.recurringExpenseId).toBeUndefined();
    expect(debt.remainingBalance).toBe(7_000);
    expect(debt.historicalPaid).toBe(1_000);
    // Only the payment with an account is a movement.
    expect(await balance()).toBe(start - 2_000);

    const grown = await loans.addCharge(userId, {
      debtId: debt.id,
      date: d('2026-10-01'),
      description: 'Para el coche',
      principal: 5_000,
      destination: DebtChargeDestination.deposit,
      depositAccountId: debitId,
    });
    expect(grown.remainingBalance).toBe(12_000);
    expect(grown.totalOwed).toBe(15_000);
    expect(await balance()).toBe(start + 3_000);

    const shrunk = await loans.deleteCharge(userId, extra(grown).id);
    expect(shrunk.remainingBalance).toBe(7_000);
    expect(await balance()).toBe(start - 2_000);

    await debts.createPayment(userId, {
      debtId: debt.id,
      isHistorical: true,
      amount: 7_000,
      date: d('2026-10-10'),
    });
    expect((await debts.findById(debt.id, userId)).status).toBe('paid_off');
  });

  it('purchase financing: every purchase adds its installments on the same due dates', async () => {
    const debt = await loans.create(userId, {
      name: 'Kueski',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      principal: 1_200,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 1_300,
      installmentsTotal: 4,
      paymentFrequency: RecurringFrequency.semimonthly,
      firstPaymentDate: d('2026-11-15'),
      startDate: d('2026-11-01'),
      paymentAccountId: debitId,
    });
    expect(initial(debt).destination).toBe(DebtChargeDestination.purchase);

    const amounts = async () =>
      (
        await prisma.recurringOccurrence.findMany({
          where: { recurringExpense: { debtId: debt.id } },
          orderBy: { dueDate: 'asc' },
        })
      )
        // How far ahead occurrences exist depends on today: compare up to Dec 15.
        .filter((o) => iso(o.dueDate) <= '2026-12-15')
        .map((o) => [iso(o.dueDate), Number(o.expectedAmount)]);
    expect(await amounts()).toEqual([
      ['2026-11-15', 325],
      ['2026-11-30', 325],
      ['2026-12-15', 325],
    ]);

    await loans.addCharge(userId, {
      debtId: debt.id,
      date: d('2026-11-20'),
      description: 'Audífonos',
      principal: 600,
      installments: 2,
      destination: DebtChargeDestination.purchase,
    });
    expect(await amounts()).toEqual([
      ['2026-11-15', 325],
      ['2026-11-30', 625],
      ['2026-12-15', 625],
    ]);
    expect((await debts.findById(debt.id, userId)).remainingBalance).toBe(
      1_900,
    );

    // A purchase whose first payment skips the next due date, given by
    // its rate: the terms are kept for editing.
    const withRate = await loans.addCharge(userId, {
      debtId: debt.id,
      date: d('2026-11-20'),
      description: 'Tenis',
      principal: 1_000,
      installments: 2,
      interestMode: LoanInterestMode.rate,
      interestRateAnnual: 60,
      includesVat: true,
      firstPaymentDate: d('2026-12-10'),
      destination: DebtChargeDestination.purchase,
    });
    const tenis = withRate.charges.find((c) => c.description === 'Tenis')!;
    expect(tenis.interestMode).toBe(LoanInterestMode.rate);
    expect(tenis.interestRateAnnual).toBe(60);
    expect(tenis.includesVat).toBe(true);
    expect(iso(tenis.firstPaymentDate!)).toBe('2026-12-10');
    expect(tenis.totalToRepay).toBeGreaterThan(1_000);
    const schedule = await tracking.schedule(userId, debt.id);
    expect(
      schedule
        .filter((s) => s.installments?.some((i) => i.description === 'Tenis'))
        .map((s) => iso(s.dueDate)),
    ).toEqual(['2026-12-15', '2026-12-31']);
    // Later tests count this loan at 1,900.
    await loans.deleteCharge(userId, tenis.id);
  });

  it("stores each purchase's installments: edit one, make them add up, rebuild on new terms", async () => {
    // Its own user: the other tests add up this user's loans.
    const userId = (
      await prisma.user.create({
        data: { name: 'Installments', email: `inst-${Date.now()}@test.local` },
      })
    ).id;
    const debitId = (
      await prisma.account.create({
        data: {
          userId,
          type: AccountType.debit,
          name: 'Débito',
          currency: 'MXN',
          balanceCurrent: 5_000,
        },
      })
    ).id;
    const debt = await loans.create(userId, {
      name: 'Didi',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      principal: 1_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 1_000,
      installmentsTotal: 4,
      paymentFrequency: RecurringFrequency.semimonthly,
      firstPaymentDate: d('2027-01-15'),
      startDate: d('2027-01-01'),
      paymentAccountId: debitId,
    });
    const rows = async (chargeId: string) =>
      (
        await prisma.debtChargeInstallment.findMany({
          where: { chargeId },
          orderBy: { number: 'asc' },
        })
      ).map((r) => ({
        id: r.id,
        date: iso(r.dueDate!),
        amount: Number(r.amount),
        edited: r.editedAt !== null,
      }));
    const first = `initial-${debt.id}`;
    expect((await rows(first)).map((r) => [r.id, r.amount])).toEqual([
      [`${first}#1`, 250],
      [`${first}#2`, 250],
      [`${first}#3`, 250],
      [`${first}#4`, 250],
    ]);

    const withCharge = await loans.addCharge(userId, {
      debtId: debt.id,
      date: d('2027-01-05'),
      description: 'Camas',
      principal: 400,
      installments: 2,
      destination: DebtChargeDestination.purchase,
    });
    const camas = withCharge.charges.find((c) => c.description === 'Camas')!;
    expect(camas.schedule.map((r) => r.amount)).toEqual([200, 200]);
    const [one, two] = await rows(camas.id);

    // One installment costs more: the loan's payment that day follows.
    await chargeSchedule.updateInstallment(userId, {
      id: two.id,
      amount: 300,
    });
    expect((await rows(camas.id)).map((r) => [r.amount, r.edited])).toEqual([
      [200, false],
      [300, true],
    ]);
    const occurrence = await prisma.recurringOccurrence.findFirst({
      where: { recurringExpense: { debtId: debt.id }, dueDate: d(two.date) },
    });
    if (occurrence) expect(Number(occurrence.expectedAmount)).toBe(550);

    // They add up to 500 against a total of 400: spread the difference.
    await chargeSchedule.settle(userId, {
      chargeId: camas.id,
      mode: ChargeSettleMode.spread,
    });
    expect((await rows(camas.id)).map((r) => r.amount)).toEqual([150, 250]);

    // Or the total becomes what they add up to.
    await chargeSchedule.updateInstallment(userId, {
      id: one.id,
      amount: 250,
    });
    await chargeSchedule.settle(userId, {
      chargeId: camas.id,
      mode: ChargeSettleMode.total,
    });
    const settled = await prisma.debtCharge.findUniqueOrThrow({
      where: { id: camas.id },
    });
    expect(Number(settled.totalToRepay)).toBe(500);
    expect(settled.interestMode).toBe(LoanInterestMode.total_amount);

    // Moved to a later due date, the next one moving along.
    const moved = await rows(camas.id);
    const dates = (await tracking.schedule(userId, debt.id)).map((r) =>
      iso(r.dueDate),
    );
    const later = dates[dates.indexOf(moved[0].date) + 1];
    await chargeSchedule.updateInstallment(userId, {
      id: one.id,
      dueDate: d(later),
      shiftFollowing: true,
    });
    const shifted = await rows(camas.id);
    expect(shifted[0].date).toBe(later);
    expect(shifted[1].date > moved[1].date).toBe(true);
    // Not onto a day that isn't one of the loan's.
    await expect(
      chargeSchedule.updateInstallment(userId, {
        id: one.id,
        dueDate: d('2027-01-20'),
      }),
    ).rejects.toThrow(/due dates/);

    // New terms: worked out again, no longer edited.
    await loans.updateCharge(userId, camas.id, {
      date: d('2027-01-05'),
      description: 'Camas',
      principal: 400,
      installments: 3,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 450,
      destination: DebtChargeDestination.purchase,
    });
    const rebuilt = await rows(camas.id);
    expect(rebuilt.map((r) => [r.amount, r.edited])).toEqual([
      [150, false],
      [150, false],
      [150, false],
    ]);
    // A description alone keeps them.
    await chargeSchedule.updateInstallment(userId, {
      id: rebuilt[2].id,
      amount: 160,
    });
    await loans.updateCharge(userId, camas.id, {
      date: d('2027-01-05'),
      description: 'Camas para perritas',
      principal: 400,
      installments: 3,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 450,
      destination: DebtChargeDestination.purchase,
    });
    expect((await rows(camas.id))[2].amount).toBe(160);

    // Purchases stored before the table: the backfill builds them once.
    await prisma.debtChargeInstallment.deleteMany({
      where: { chargeId: first },
    });
    expect(await chargeSchedule.backfill()).toBeGreaterThanOrEqual(1);
    expect((await rows(first)).map((r) => r.amount)).toEqual([
      250, 250, 250, 250,
    ]);
  });

  it('a recurring suggestion becomes a loan, with AI describing it', async () => {
    // Written for a day in early November 2026 (Oct 5 is the last monthly
    // payment; the 60-day horizon reaches Dec 20 but not Jan 20).
    await on('2026-11-01', async () => {
      for (const date of [
        '2026-07-05',
        '2026-08-05',
        '2026-09-05',
        '2026-10-05',
      ]) {
        await prisma.transaction.create({
          data: {
            userId,
            accountId: debitId,
            type: TransactionType.expense,
            amount: 1_500,
            currency: 'MXN',
            txnDate: d(date),
            description: 'PAGO KUBO FINANCIERO',
            merchantName: 'KUBO FINANCIERO',
            source: TransactionSource.imported,
          },
        });
      }
      const [suggestion] = await suggestions.list(userId);
      expect(suggestion).toBeDefined();

      ai.extractFromText.mockReset();
      ai.extractFromText.mockResolvedValueOnce({
        model: { modelId: 'test-model' },
        data: {
          name: 'Préstamo Kubo',
          lenderName: 'Kubo Financiero',
          loanType: 'institutional',
        },
      });
      const draft = await suggestions.loanDraft(userId, suggestion.fingerprint);
      expect(draft).toEqual(
        expect.objectContaining({
          name: 'Préstamo Kubo',
          lenderName: 'Kubo Financiero',
          loanType: LoanType.institutional,
          paymentFrequency: RecurringFrequency.monthly,
          installmentAmount: 1_500,
          paymentsDetected: 4,
          classifiedBy: 'ai',
        }),
      );
      // Cached: a second draft does not ask the AI again.
      await suggestions.loanDraft(userId, suggestion.fingerprint);
      expect(ai.extractFromText).toHaveBeenCalledTimes(1);

      const debt = await loans.acceptSuggestion(
        userId,
        suggestion.fingerprint,
        {
          principal: 15_000,
          installmentsTotal: 12,
          installmentsPaid: 6,
          firstPaymentDate: d('2026-05-05'),
        },
      );
      expect(debt.name).toBe('Préstamo Kubo');
      expect(debt.totalToRepay).toBe(18_000);
      expect(debt.payments.filter((p) => p.transactionId)).toHaveLength(4);
      expect(
        debt.payments
          .filter((p) => p.isHistorical)
          .map((p) => iso(p.date))
          .sort(),
      ).toEqual(['2026-05-05', '2026-06-05']);
      expect(debt.remainingBalance).toBe(9_000);
      expect(await suggestions.list(userId)).toHaveLength(0);
    });
  });

  it('lists the whole schedule and proposes bank movements for open payments', async () => {
    // Written for a day in early November 2026 (Oct 5 is the last monthly
    // payment; the 60-day horizon reaches Dec 20 but not Jan 20).
    await on('2026-11-01', async () => {
      const debt = await loans.create(userId, {
        name: 'Préstamo Azteca',
        kind: DebtKind.loan,
        loanType: LoanType.institutional,
        lenderName: 'Banco Azteca',
        principal: 6_000,
        interestMode: LoanInterestMode.installment_amount,
        installmentAmount: 1_100,
        installmentsTotal: 6,
        paymentFrequency: RecurringFrequency.monthly,
        firstPaymentDate: d('2026-09-20'),
        installmentsPaid: 1,
        paymentAccountId: debitId,
      });

      const schedule = await tracking.schedule(userId, debt.id);
      expect(
        schedule.map((i) => [
          iso(i.dueDate),
          i.status,
          i.isHistorical,
          i.projected,
        ]),
      ).toEqual([
        ['2026-09-20', 'paid', true, false],
        ['2026-10-20', 'upcoming', false, false],
        ['2026-11-20', 'upcoming', false, false],
        ['2026-12-20', 'upcoming', false, false],
        ['2027-01-20', 'upcoming', false, true],
        ['2027-02-20', 'upcoming', false, true],
      ]);

      // A bank movement two days after October's payment, naming the lender.
      const movement = await prisma.transaction.create({
        data: {
          userId,
          accountId: debitId,
          type: TransactionType.expense,
          amount: 1_100,
          currency: 'MXN',
          txnDate: d('2026-10-22'),
          description: 'PAGO AZTECA 0021',
          merchantName: 'PAGO AZTECA 0021',
          source: TransactionSource.imported,
        },
      });
      const candidates = await tracking.paymentCandidates(userId, debt.id);
      expect(candidates).toEqual([
        expect.objectContaining({
          transactionId: movement.id,
          reason: 'text',
          expectedAmount: 1_100,
        }),
      ]);
      expect(iso(candidates[0].dueDate)).toBe('2026-10-20');

      const confirmed = await tracking.confirmPayment(
        userId,
        candidates[0].occurrenceId,
        movement.id,
      );
      expect(
        confirmed.payments.filter((p) => p.transactionId === movement.id),
      ).toHaveLength(1);
      expect(confirmed.remainingBalance).toBe(6_600 - 2_200);
      // The merchant is learned so later syncs reconcile on their own.
      const expense = await prisma.recurringExpense.findUniqueOrThrow({
        where: { debtId: debt.id },
      });
      expect(expense.merchantPattern).toBe('PAGO AZTECA');
      expect(await tracking.paymentCandidates(userId, debt.id)).toEqual([]);
    });
  });

  it('sums the debts by type, payments by month and the projected balance', async () => {
    const result = await insights.insights(userId, { months: 12, horizon: 24 });
    const types = new Map(result.byType.map((t) => [t.type, t]));
    expect(types.get('institutional')?.count).toBeGreaterThanOrEqual(2);
    expect(types.get('purchase_financing')?.remaining).toBe(1_900);
    // The YoTePresto loan registered 4 payments made before (June–September).
    const june = result.paidByMonth.find((m) => m.month === '2026-06');
    expect(june?.historical).toBeGreaterThan(0);
    expect(june?.counted).toBe(0);
    const owed = result.byType
      .filter((t) => t.type !== 'msi')
      .reduce((sum, t) => sum + t.remaining, 0);
    expect(result.projection).toHaveLength(24);
    expect(result.projection[0].debt).toBeLessThan(owed);
    expect(result.projection[23].debt).toBeLessThanOrEqual(
      result.projection[0].debt,
    );
    expect(result.upcoming.days90).toBeGreaterThanOrEqual(
      result.upcoming.days30,
    );
    expect(result.monthlyPayments).toBeGreaterThan(0);
  });

  it('refuses incomplete or inconsistent loans', async () => {
    const base = {
      name: 'Banco',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      principal: 10_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 12_000,
      installmentsTotal: 12,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: d('2026-11-01'),
    };
    // An opening fee: bank or lender loans only, and below the principal.
    await expect(
      loans.create(userId, { ...base, openingFee: 10_000 }),
    ).rejects.toThrow(ValidationError);
    await expect(
      loans.create(userId, {
        ...base,
        loanType: LoanType.personal,
        openingFee: 100,
      }),
    ).rejects.toThrow(ValidationError);
    // Fixed-term loans need a schedule.
    await expect(
      loans.create(userId, { ...base, paymentFrequency: undefined }),
    ).rejects.toThrow(ValidationError);
    // Less to repay than borrowed.
    await expect(
      loans.create(userId, { ...base, totalToRepay: 9_000 }),
    ).rejects.toThrow(ValidationError);
    // More payments made than the loan has.
    await expect(
      loans.create(userId, { ...base, installmentsPaid: 13 }),
    ).rejects.toThrow(ValidationError);
    // Past payments worth more than the loan.
    await expect(
      loans.create(userId, {
        ...base,
        loanType: LoanType.personal,
        historicalPayments: [{ amount: 20_000, date: d('2026-10-01') }],
      }),
    ).rejects.toThrow(DebtOverpaymentError);
    // A deposit needs its account; a purchase needs its installments.
    await expect(
      loans.create(userId, {
        ...base,
        destination: DebtChargeDestination.deposit,
      }),
    ).rejects.toThrow(ValidationError);
    expect(await prisma.debt.count({ where: { userId, name: 'Banco' } })).toBe(
      0,
    );
  });

  it('adds a fixed fee to every payment and reprices the open ones when it changes', async () => {
    const debt = await loans.create(userId, {
      name: 'YoTePresto comisión',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      principal: 200_000,
      interestMode: LoanInterestMode.rate,
      interestRateAnnual: 18.9,
      includesVat: true,
      periodicFee: 299,
      paymentFrequency: RecurringFrequency.monthly,
      installmentsTotal: 24,
      firstPaymentDate: d('2027-01-27'),
      paymentAccountId: debitId,
    });
    expect(debt.installmentAmount).toBe(10_667.13);
    expect(debt.periodicFee).toBe(299);
    const open = () =>
      prisma.recurringOccurrence.findMany({
        where: { recurringExpense: { debtId: debt.id }, status: 'upcoming' },
      });

    // The amortization table splits each payment.
    const table = await tracking.schedule(userId, debt.id);
    expect(table[0]).toMatchObject({
      amount: 10_667.13,
      principal: 6_714.13,
      interest: 3_150,
      vat: 504,
      fee: 299,
      balance: 193_285.87,
    });
    expect(table.at(-1)?.balance).toBe(0);

    const without = await loans.update(userId, debt.id, { periodicFee: 0 });
    expect(without.installmentAmount).toBe(10_368.13);
    expect(without.periodicFee).toBeUndefined();
    expect(
      (
        await prisma.recurringExpense.findUniqueOrThrow({
          where: { debtId: debt.id },
        })
      ).amount.toNumber(),
    ).toBe(10_368.13);
    for (const o of await open()) {
      expect(o.expectedAmount.toNumber()).toBe(10_368.13);
    }

    // Fewer payments: a higher payment and no due dates after the new end.
    const shorter = await loans.update(userId, debt.id, {
      installmentsTotal: 12,
      name: 'YoTePresto 12',
      lenderName: 'YoTePresto',
    });
    expect(shorter.name).toBe('YoTePresto 12');
    expect(shorter.installmentsTotal).toBe(12);
    expect(shorter.installmentAmount).toBeGreaterThan(10_368.13);
    const expense = await prisma.recurringExpense.findUniqueOrThrow({
      where: { debtId: debt.id },
    });
    expect(iso(expense.endDate!)).toBe('2027-12-27');
    for (const o of await open()) {
      expect(iso(o.dueDate) <= '2027-12-27').toBe(true);
      expect(o.expectedAmount.toNumber()).toBe(shorter.installmentAmount);
    }
    // Names may repeat (two loans with one lender kept apart).
    expect((await loans.update(userId, debt.id, { name: 'Kueski' })).name).toBe(
      'Kueski',
    );
    await loans.update(userId, debt.id, { name: 'YoTePresto 12' });

    await expect(
      loans.create(userId, {
        name: 'Kueski con comisión',
        kind: DebtKind.loan,
        loanType: LoanType.purchase_financing,
        principal: 1_000,
        interestMode: LoanInterestMode.total_amount,
        totalToRepay: 1_200,
        installmentsTotal: 4,
        paymentFrequency: RecurringFrequency.semimonthly,
        firstPaymentDate: d('2026-11-15'),
        periodicFee: 50,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('reprices the payments assumed before registering when the terms change', async () => {
    const debt = await loans.create(userId, {
      name: 'YoTePresto previos',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      principal: 200_000,
      interestMode: LoanInterestMode.rate,
      interestRateAnnual: 18.9,
      includesVat: true,
      paymentFrequency: RecurringFrequency.monthly,
      installmentsTotal: 24,
      firstPaymentDate: d('2026-01-26'),
      installmentsPaid: 10,
      paymentAccountId: debitId,
    });
    expect(debt.totalPaid).toBeCloseTo(103_681.3, 2);

    const withFee = await loans.update(userId, debt.id, { periodicFee: 299 });
    expect(withFee.totalPaid).toBeCloseTo(106_671.3, 2);
    expect(withFee.remainingBalance).toBeCloseTo(
      withFee.totalOwed - 106_671.3,
      2,
    );
    expect(
      (await prisma.debtPayment.findMany({ where: { debtId: debt.id } })).every(
        (p) => p.amount.toNumber() === 10_667.13,
      ),
    ).toBe(true);
  });

  it('edits the amount and opening fee and corrects the deposit', async () => {
    const before = await balance();
    const debt = await loans.create(userId, {
      name: 'Préstamo editable',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      principal: 10_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 12_000,
      installmentsTotal: 6,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: d('2027-02-01'),
      destination: DebtChargeDestination.deposit,
      depositAccountId: debitId,
      openingFee: 500,
    });
    expect(await balance()).toBe(before + 9_500);

    const edited = await loans.update(userId, debt.id, {
      principal: 11_000,
      openingFee: 0,
      startDate: d('2027-01-10'),
    });
    expect(await balance()).toBe(before + 11_000);
    expect(edited.openingFee).toBeUndefined();
    expect(edited.principal).toBe(11_000);
    // Given by its total: the total stays, the interest shrinks.
    expect(edited.totalToRepay).toBe(12_000);
    expect(edited.installmentAmount).toBe(2_000);
    expect(iso(edited.startDate!)).toBe('2027-01-10');

    await expect(
      loans.update(userId, debt.id, { principal: 13_000 }),
    ).rejects.toThrow(ValidationError);
  });

  it('links personal loans to contacts, created from the name when needed', async () => {
    const contacts = new ContactsService(prisma);
    const ana = await contacts.create(userId, '  Ana   López ');
    expect(ana.name).toBe('Ana López');
    expect((await contacts.create(userId, 'ana lópez')).id).toBe(ana.id);

    const byId = await loans.create(userId, {
      name: 'Préstamo de Ana',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderContactId: ana.id,
      principal: 1_000,
    });
    expect(byId.lenderContactId).toBe(ana.id);
    expect(byId.lenderName).toBe('Ana López');

    const byName = await loans.create(userId, {
      name: 'Préstamo de Luis',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Luis',
      principal: 500,
    });
    const luis = (await contacts.findMany(userId)).find(
      (c) => c.name === 'Luis',
    );
    expect(byName.lenderContactId).toBe(luis?.id);

    // How each amount was lent, and an unknown loan date.
    const lent = await loans.addCharge(userId, {
      debtId: byId.id,
      date: d('2026-11-01'),
      description: 'Amazon',
      principal: 1_000,
      destination: DebtChargeDestination.purchase,
      lendingMethod: LendingMethod.credit_card,
    });
    expect(extra(lent).lendingMethod).toBe(LendingMethod.credit_card);
    expect(lent.remainingBalance).toBe(2_000);
    // A personal loan's amounts are edited one by one, not on the loan.
    await expect(
      loans.update(userId, byId.id, { lendingMethod: LendingMethod.cash }),
    ).rejects.toThrow(ValidationError);

    const moved = await loans.update(userId, byName.id, {
      lenderContactId: ana.id,
    });
    expect(moved.lenderName).toBe('Ana López');
    const cleared = await loans.update(userId, byName.id, {
      lenderContactId: null,
    });
    expect(cleared.lenderContactId).toBeUndefined();
    expect(cleared.lenderName).toBeUndefined();

    await expect(
      loans.create(userId, {
        name: 'Banco con contacto',
        kind: DebtKind.loan,
        loanType: LoanType.institutional,
        lenderContactId: ana.id,
        principal: 1_000,
        interestMode: LoanInterestMode.total_amount,
        totalToRepay: 1_100,
        installmentsTotal: 2,
        paymentFrequency: RecurringFrequency.monthly,
        firstPaymentDate: d('2027-01-01'),
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('starts a personal loan at 0 and adds each amount later', async () => {
    const empty = await loans.create(userId, {
      name: 'Tarjeta de Pepe',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Pepe',
      principal: 0,
      destination: DebtChargeDestination.deposit,
    });
    expect(empty.status).toBe('active');
    expect(empty.remainingBalance).toBe(0);
    expect(empty.disbursementTransactionId).toBeUndefined();

    const lent = await loans.addCharge(userId, {
      debtId: empty.id,
      date: d('2026-11-01'),
      description: 'Amazon',
      principal: 1_000,
      destination: DebtChargeDestination.purchase,
      lendingMethod: LendingMethod.credit_card,
    });
    expect(lent.remainingBalance).toBe(1_000);

    const paid = await loans.recordPayment(userId, {
      debtId: empty.id,
      accountId: debitId,
      amount: 1_000,
      date: d('2026-11-02'),
    });
    expect(paid.status).toBe('paid_off');

    await expect(
      loans.create(userId, {
        name: 'Banco en cero',
        kind: DebtKind.loan,
        loanType: LoanType.institutional,
        principal: 0,
        interestMode: LoanInterestMode.total_amount,
        totalToRepay: 100,
        installmentsTotal: 1,
        paymentFrequency: RecurringFrequency.monthly,
        firstPaymentDate: d('2027-01-01'),
      }),
    ).rejects.toThrow('greater than 0');
  });

  it('files payments under Loans & Debts and keeps what the money was for', async () => {
    const owner = await prisma.user.create({
      data: { name: 'Categories', email: `loan-cats-${Date.now()}@test.local` },
    });
    await syncCategoryCatalog(prisma);
    const categoryId = async (key: string) =>
      (
        await prisma.category.findFirstOrThrow({
          where: { userId: null, key },
        })
      ).id;
    const loanPayments = await categoryId('categories.debts.loan_payments');
    const installmentPayments = await categoryId(
      'categories.debts.installment_payments',
    );
    const electronics = await categoryId('categories.shopping.electronics');
    const account = await prisma.account.create({
      data: {
        userId: owner.id,
        type: AccountType.debit,
        name: 'Débito',
        currency: 'MXN',
        balanceCurrent: 10_000,
      },
    });

    const kueski = await loans.create(owner.id, {
      name: 'Kueski celular',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      principal: 3_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 3_600,
      installmentsTotal: 6,
      paymentFrequency: RecurringFrequency.biweekly,
      firstPaymentDate: d('2026-11-10'),
      paymentAccountId: account.id,
      purposeCategoryId: electronics,
    });
    expect(initial(kueski).purposeCategoryId).toBe(electronics);
    const expense = await prisma.recurringExpense.findUniqueOrThrow({
      where: { debtId: kueski.id },
    });
    expect(expense.categoryId).toBe(installmentPayments);

    const withCharge = await loans.addCharge(owner.id, {
      debtId: kueski.id,
      date: d('2026-11-12'),
      principal: 500,
      installments: 2,
      destination: DebtChargeDestination.purchase,
      purposeCategoryId: electronics,
    });
    expect(extra(withCharge).purposeCategoryId).toBe(electronics);

    // An uncategorized bank movement confirmed as a payment takes the loan's.
    const movement = await prisma.transaction.create({
      data: {
        userId: owner.id,
        accountId: account.id,
        type: TransactionType.expense,
        amount: 600,
        currency: 'MXN',
        txnDate: d('2026-11-10'),
        description: 'KUESKI PAY',
        source: TransactionSource.imported,
      },
    });
    const occurrence = await prisma.recurringOccurrence.findFirstOrThrow({
      where: { recurringExpenseId: expense.id },
      orderBy: { dueDate: 'asc' },
    });
    await tracking.confirmPayment(owner.id, occurrence.id, movement.id);
    expect(
      (
        await prisma.transaction.findUniqueOrThrow({
          where: { id: movement.id },
        })
      ).categoryId,
    ).toBe(installmentPayments);

    const personal = await loans.create(owner.id, {
      name: 'Préstamo de Ana',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Ana',
      principal: 2_000,
    });
    await loans.recordPayment(owner.id, {
      debtId: personal.id,
      accountId: account.id,
      amount: 500,
      date: d('2026-11-01'),
    });
    const payment = await prisma.debtPayment.findFirstOrThrow({
      where: { debtId: personal.id },
      include: { transaction: true },
    });
    expect(payment.transaction?.categoryId).toBe(loanPayments);

    await expect(
      loans.create(owner.id, {
        name: 'Otro',
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        principal: 100,
        purposeCategoryId: 'not-a-category',
      }),
    ).rejects.toThrow('Category not found');

    const cleared = await debts.update(personal.id, owner.id, {
      purposeCategoryId: electronics,
    });
    expect(cleared.purposeCategoryId).toBe(electronics);
    expect(
      (await debts.update(personal.id, owner.id, { purposeCategoryId: null }))
        .purposeCategoryId,
    ).toBeUndefined();
  });

  it('schedules a personal loan bought in installments and edits its charges', async () => {
    const today = new Date(
      Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth(),
        new Date().getUTCDate(),
      ),
    );
    const loan = await loans.create(userId, {
      name: 'Tarjeta de Ana',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Ana',
      principal: 0,
    });
    expect(loan.recurringExpenseId).toBeUndefined();

    const bought = await loans.addCharge(userId, {
      debtId: loan.id,
      date: today,
      description: 'Pantalla',
      principal: 3_000,
      installments: 3,
      destination: DebtChargeDestination.purchase,
      lendingMethod: LendingMethod.credit_card,
    });
    expect(bought.recurringExpenseId).toBeDefined();
    expect(bought.remainingBalance).toBe(3_000);

    const schedule = await tracking.schedule(userId, loan.id);
    expect(schedule.map((s) => s.amount)).toEqual([1_000, 1_000, 1_000]);
    expect(
      schedule.map((s) => s.installments?.map((i) => `${i.number}/${i.of}`)),
    ).toEqual([['1/3'], ['2/3'], ['3/3']]);
    // One a month, from a month after the purchase.
    const months = schedule.map(
      (s) => s.dueDate.getUTCFullYear() * 12 + s.dueDate.getUTCMonth(),
    );
    const start = today.getUTCFullYear() * 12 + today.getUTCMonth();
    expect(months).toEqual([start + 1, start + 2, start + 3]);
    expect(schedule[0].occurrenceId).toBeDefined();

    const chargeId = bought.charges[0].id;
    const before = await balance();
    const edited = await loans.updateCharge(userId, chargeId, {
      date: today,
      description: 'Pantalla 55"',
      principal: 3_600,
      installments: 3,
      destination: DebtChargeDestination.deposit,
      depositAccountId: debitId,
    });
    expect(edited.remainingBalance).toBe(3_600);
    expect(edited.charges[0].description).toBe('Pantalla 55"');
    expect(edited.charges[0].depositAccountId).toBe(debitId);
    expect(await balance()).toBe(before + 3_600);
    expect(
      (await tracking.schedule(userId, loan.id)).map((s) => s.amount),
    ).toEqual([1_200, 1_200, 1_200]);

    // Back to a purchase: the deposit goes away.
    await loans.updateCharge(userId, chargeId, {
      date: today,
      principal: 3_600,
      installments: 3,
      destination: DebtChargeDestination.purchase,
    });
    expect(await balance()).toBe(before);

    // A personal loan with a fixed payment takes amounts without a term.
    const fixed = await loans.create(userId, {
      name: 'Préstamo fijo de Luis',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Luis',
      principal: 2_000,
      installmentAmount: 500,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: d('2027-01-01'),
    });
    await expect(
      loans.addCharge(userId, {
        debtId: fixed.id,
        date: today,
        principal: 600,
        installments: 3,
        destination: DebtChargeDestination.purchase,
      }),
    ).rejects.toThrow('fixed payment');
  });

  it('records installments of a purchase paid before registering it', async () => {
    const now = new Date();
    // Three months ago, on a day every month has.
    const bought = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 10),
    );
    const loan = await loans.create(userId, {
      name: 'Tarjeta de Sofía',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Sofía',
      principal: 0,
    });
    const before = await expenses();
    const added = await loans.addCharge(userId, {
      debtId: loan.id,
      date: bought,
      description: 'Aspiradora',
      principal: 3_000,
      installments: 3,
      installmentsPaid: 2,
      destination: DebtChargeDestination.purchase,
    });
    expect(added.remainingBalance).toBe(1_000);
    expect(extra(added).installmentsPaid).toBe(2);
    // Historical: no expense movements.
    expect(await expenses()).toBe(before);

    const schedule = await tracking.schedule(userId, loan.id);
    expect(
      schedule.map((s) => [
        s.isHistorical,
        s.amount,
        s.installments?.map((i) => `${i.number}/${i.of}`).join(),
      ]),
    ).toEqual([
      [true, 1_000, '1/3'],
      [true, 1_000, '2/3'],
      [false, 1_000, '3/3'],
    ]);

    // Deleting one of them asks for that installment again.
    const historical = added.payments.find((p) => p.isHistorical)!;
    await debts.deleteHistoricalPayment(historical.id, userId);
    const fewer = await debts.findById(loan.id, userId);
    expect(fewer.charges[0].installmentsPaid).toBe(1);
    expect(fewer.remainingBalance).toBe(2_000);

    // Editing it rewrites them.
    const edited = await loans.updateCharge(userId, extra(added).id, {
      date: bought,
      principal: 3_000,
      installments: 3,
      installmentsPaid: 3,
      destination: DebtChargeDestination.purchase,
    });
    expect(edited.remainingBalance).toBe(0);
    expect(edited.status).toBe('paid_off');

    await expect(
      loans.addCharge(userId, {
        debtId: loan.id,
        date: bought,
        principal: 100,
        installments: 2,
        installmentsPaid: 3,
        destination: DebtChargeDestination.purchase,
      }),
    ).rejects.toThrow('cannot exceed');

    // Removing the charge removes its payments.
    await loans.deleteCharge(userId, extra(added).id);
    expect(await prisma.debtPayment.count({ where: { debtId: loan.id } })).toBe(
      0,
    );
  });

  it('labels each paid-before row with its own purchase', async () => {
    const loan = await loans.create(userId, {
      name: 'Kueski 2',
      description: 'Pantalla',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      principal: 1_200,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 1_200,
      installmentsTotal: 12,
      installmentsPaid: 2,
      paymentFrequency: RecurringFrequency.semimonthly,
      firstPaymentDate: d('2026-10-15'),
    });
    expect(initial(loan).description).toBe('Pantalla');
    const added = await loans.addCharge(userId, {
      debtId: loan.id,
      date: d('2026-10-15'),
      // Bought on a due date: its first payment is that same day.
      firstPaymentDate: d('2026-10-15'),
      description: 'Aspiradora',
      principal: 2_400,
      installments: 12,
      installmentsPaid: 2,
      destination: DebtChargeDestination.purchase,
    });
    const label = (s: {
      installments?: { description?: string; number: number }[];
    }) => s.installments?.map((i) => `${i.description} ${i.number}`).join();
    const paidBefore = async () =>
      (await tracking.schedule(userId, loan.id))
        .filter((s) => s.isHistorical)
        .map((s) => [iso(s.dueDate), s.amount, label(s)])
        .sort((a, b) => String(a).localeCompare(String(b)));
    expect(await paidBefore()).toEqual([
      ['2026-10-15', 100, 'Pantalla 1'],
      ['2026-10-15', 200, 'Aspiradora 1'],
      ['2026-10-31', 100, 'Pantalla 2'],
      ['2026-10-31', 200, 'Aspiradora 2'],
    ]);

    // A new date moves its paid-before installments; none stay behind.
    await loans.updateCharge(userId, extra(added).id, {
      date: d('2026-10-20'),
      description: 'Aspiradora',
      principal: 2_400,
      installments: 12,
      installmentsPaid: 2,
      destination: DebtChargeDestination.purchase,
    });
    expect(await paidBefore()).toEqual([
      ['2026-10-15', 100, 'Pantalla 1'],
      ['2026-10-31', 100, 'Pantalla 2'],
      ['2026-10-31', 200, 'Aspiradora 1'],
      ['2026-11-15', 200, 'Aspiradora 2'],
    ]);
    expect((await debts.findById(loan.id, userId)).remainingBalance).toBe(
      3_600 - 600,
    );
  });

  it('moves an open installment to another day', async () => {
    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const loan = await loans.create(userId, {
      name: 'Didi',
      description: 'Bocina',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      principal: 1_200,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 1_200,
      installmentsTotal: 6,
      paymentFrequency: RecurringFrequency.semimonthly,
      firstPaymentDate: today,
    });
    const open = () =>
      prisma.recurringOccurrence.findMany({
        where: {
          recurringExpense: { debtId: loan.id },
          status: OccurrenceStatus.upcoming,
        },
        orderBy: { dueDate: 'asc' },
      });
    const target = (await open()).find(
      (o) => o.dueDate.getTime() >= today.getTime() + 5 * 86_400_000,
    )!;
    const original = target.dueDate;
    const moved = new Date(original.getTime() - 3 * 86_400_000);

    await loans.reschedulePayment(userId, target.id, moved);
    const after = await prisma.recurringOccurrence.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(iso(after.dueDate)).toBe(iso(moved));
    expect(iso(after.originalDueDate!)).toBe(iso(original));

    // Not generated again on its schedule date, and still priced by it.
    await loans.addCharge(userId, {
      debtId: loan.id,
      date: today,
      firstPaymentDate: today,
      description: 'Audífonos',
      principal: 600,
      installments: 6,
      destination: DebtChargeDestination.purchase,
    });
    const dates = (await open()).map((o) => iso(o.dueDate));
    expect(dates).not.toContain(iso(original));
    expect(dates).toContain(iso(moved));
    const repriced = await prisma.recurringOccurrence.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(Number(repriced.expectedAmount)).toBe(300);
    const row = (await tracking.schedule(userId, loan.id)).find(
      (s) => s.occurrenceId === target.id,
    )!;
    expect(iso(row.dueDate)).toBe(iso(moved));
    expect(row.installments?.map((i) => i.description)).toEqual([
      'Bocina',
      'Audífonos',
    ]);

    // Not onto another scheduled date; back to its own clears the move.
    const other = (await open()).find((o) => o.id !== target.id)!;
    await expect(
      loans.reschedulePayment(userId, target.id, other.dueDate),
    ).rejects.toThrow('already a payment');
    await loans.reschedulePayment(userId, target.id, original);
    const back = await prisma.recurringOccurrence.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(back.originalDueDate).toBeNull();
  });

  it('money already spent: no deposit, and an existing deposit can be taken off the balance', async () => {
    const before = await balance();

    // An old loan: only the debt is recorded.
    const old = await loans.create(userId, {
      name: 'Préstamo viejo',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      lenderName: 'Banco',
      principal: 10_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 12_000,
      paymentFrequency: RecurringFrequency.monthly,
      installmentsTotal: 12,
      startDate: d('2025-12-26'),
      firstPaymentDate: d('2026-01-26'),
      destination: DebtChargeDestination.deposit,
      depositAddsToBalance: false,
    });
    expect(old.destination).toBe(DebtChargeDestination.deposit);
    expect(old.disbursementTransactionId).toBeUndefined();
    expect(old.depositAddsToBalance).toBe(false);
    expect(await balance()).toBe(before);

    // Registered with a deposit, then marked as spent: the deposit goes.
    const spent = await loans.create(userId, {
      name: 'Préstamo gastado',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      lenderName: 'Banco',
      principal: 5_000,
      interestMode: LoanInterestMode.total_amount,
      totalToRepay: 6_000,
      paymentFrequency: RecurringFrequency.monthly,
      installmentsTotal: 6,
      startDate: d('2025-12-26'),
      firstPaymentDate: d('2026-01-26'),
      destination: DebtChargeDestination.deposit,
      depositAccountId: debitId,
    });
    expect(await balance()).toBe(before + 5_000);
    expect(spent.depositAddsToBalance).toBe(true);
    const depositId = spent.disbursementTransactionId!;
    const edited = await loans.update(userId, spent.id, {
      depositAddsToBalance: false,
    });
    expect(edited.disbursementTransactionId).toBeUndefined();
    expect(edited.depositAddsToBalance).toBe(false);
    expect(await balance()).toBe(before);
    expect(
      await prisma.transaction.findUnique({ where: { id: depositId } }),
    ).toBeNull();

    // A personal loan's later amount, also already spent.
    const personal = await loans.create(userId, {
      name: 'Prima',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Prima',
      principal: 0,
    });
    const withCharge = await loans.addCharge(userId, {
      debtId: personal.id,
      date: d('2026-01-10'),
      principal: 2_000,
      destination: DebtChargeDestination.deposit,
      depositAddsToBalance: false,
    });
    expect(extra(withCharge).transactionId).toBeUndefined();
    expect(extra(withCharge).depositAddsToBalance).toBe(false);
    expect(await balance()).toBe(before);

    for (const debt of [old, edited, withCharge]) {
      await debts.delete(debt.id, userId);
    }
  });

  it('links expenses to loan payments from either side and unlinks them', async () => {
    const debt = await loans.create(userId, {
      name: 'Préstamo DiDi',
      kind: DebtKind.loan,
      loanType: LoanType.institutional,
      lenderName: 'DiDi',
      principal: 5_000,
      interestMode: LoanInterestMode.installment_amount,
      installmentAmount: 990.19,
      installmentsTotal: 6,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: d('2026-09-03'),
      installmentsPaid: 1,
      paymentAccountId: debitId,
    });
    const occurrences = await prisma.recurringOccurrence.findMany({
      where: { recurringExpense: { debtId: debt.id } },
      orderBy: { dueDate: 'asc' },
    });
    const byDay = new Map(occurrences.map((o) => [iso(o.dueDate), o]));
    const september = byDay.get('2026-09-03')!;
    const october = byDay.get('2026-10-03')!;
    const november = byDay.get('2026-11-03')!;
    expect(september.status).toBe(OccurrenceStatus.paid);
    const owed = debt.remainingBalance;

    const movement = (day: string, amount: number, text: string) =>
      prisma.transaction.create({
        data: {
          userId,
          accountId: debitId,
          type: TransactionType.expense,
          amount,
          currency: 'MXN',
          txnDate: d(day),
          description: text,
          merchantName: text,
          source: TransactionSource.imported,
        },
      });

    // From the movement: the payment due that same day is suggested.
    const octoberMovement = await movement(
      '2026-10-03',
      990.19,
      'DIDI*PRESTAMOS 2',
    );
    const options = await links.linkOptions(userId, octoberMovement.id);
    expect(options.suggestedDebtId).toBe(debt.id);
    const loan = options.loans.find((l) => l.debtId === debt.id)!;
    expect(loan.suggestedOccurrenceId).toBe(october.id);
    expect(
      loan.payments.find((p) => p.occurrenceId === september.id)?.state,
    ).toBe('paid_without_movement');
    const linked = await links.link(userId, october.id, octoberMovement.id);
    expect(linked.remainingBalance).toBeCloseTo(owed - 990.19, 2);
    await expect(
      links.link(userId, october.id, octoberMovement.id),
    ).rejects.toBeInstanceOf(ConflictError);

    // From the loan: movements close in amount, those naming it first.
    const named = await movement('2026-11-02', 990.19, 'DIDI*PRESTAMOS 2');
    const other = await movement('2026-11-04', 985, 'OXXO REFORMA');
    await movement('2026-11-03', 500, 'DIDI*PRESTAMOS 2');
    const candidates = await links.expenseCandidates(userId, november.id);
    expect(candidates.map((c) => c.transactionId)).toEqual([
      named.id,
      other.id,
    ]);
    expect(candidates[0]).toMatchObject({ nameMatch: true, exactAmount: true });
    const searched = await links.expenseCandidates(userId, november.id, 'didi');
    // Any amount, but not the movement already linked in October.
    expect(searched).toHaveLength(2);
    expect(searched.map((c) => c.transactionId)).not.toContain(
      octoberMovement.id,
    );

    // A payment made before registering the loan takes a movement.
    const septemberMovement = await movement('2026-09-03', 990.19, 'DIDI PAGO');
    const withHistory = await links.link(
      userId,
      september.id,
      septemberMovement.id,
    );
    expect(withHistory.historicalPaid).toBe(0);
    expect(withHistory.remainingBalance).toBeCloseTo(owed - 990.19, 2);
    expect(
      (
        await prisma.transaction.findUniqueOrThrow({
          where: { id: septemberMovement.id },
        })
      ).categoryId,
    ).not.toBeNull();

    // Unlinked and kept paid: historical again, the movement stays.
    const kept = await links.unlink(userId, september.id, true);
    expect(kept.historicalPaid).toBe(990.19);
    expect(kept.remainingBalance).toBeCloseTo(owed - 990.19, 2);
    expect(
      await prisma.transaction.findUnique({
        where: { id: septemberMovement.id },
      }),
    ).not.toBeNull();
    const schedule = await tracking.schedule(userId, debt.id);
    expect(schedule.find((i) => i.occurrenceId === september.id)).toMatchObject(
      { status: 'paid', isHistorical: true },
    );

    // Unlinked and reopened: owed again.
    const reopened = await links.unlink(userId, october.id, false);
    expect(reopened.remainingBalance).toBe(owed);
    expect(
      (
        await prisma.recurringOccurrence.findUniqueOrThrow({
          where: { id: october.id },
        })
      ).status,
    ).toBe(OccurrenceStatus.upcoming);

    await prisma.recurringOccurrence.updateMany({
      where: { recurringExpense: { debtId: debt.id } },
      data: { transactionId: null },
    });
    await debts.delete(debt.id, userId);
  });

  it('card purchase in installments: cut-off schedule, billed installments, its charge and the card bills the rest', async () => {
    const card = await prisma.account.create({
      data: {
        userId,
        type: AccountType.credit,
        name: 'Tarjeta MSI',
        currency: 'MXN',
        balanceCurrent: 0,
        creditCardTerms: { create: { statementDay: 7, paymentDueDay: 27 } },
      },
    });
    const purchase = await prisma.transaction.create({
      data: {
        userId,
        accountId: card.id,
        type: TransactionType.expense,
        amount: 6000,
        balanceEffect: -6000,
        currency: 'MXN',
        txnDate: d('2026-06-10'),
        description: 'LIVERPOOL PANTALLA',
        merchantName: 'LIVERPOOL',
        source: TransactionSource.manual,
      },
    });

    const debt = await loans.create(userId, {
      name: 'Pantalla Liverpool',
      kind: DebtKind.loan,
      loanType: LoanType.card_installments,
      principal: 6000,
      installmentsTotal: 6,
      startDate: d('2026-06-10'),
      linkedAccountId: card.id,
    });
    const billed = billedInstallments(
      '2026-06-10',
      6,
      { statementDay: 7, paymentDueDay: 27 },
      iso(new Date()),
    );
    expect(debt).toMatchObject({
      loanType: LoanType.card_installments,
      totalToRepay: 6000,
      installmentAmount: 1000,
      installmentsTotal: 6,
    });
    expect(debt.dueDate && iso(debt.dueDate)).toBe('2026-12-07');
    expect(debt.payments).toHaveLength(billed);
    expect(debt.payments.every((p) => p.isHistorical)).toBe(true);
    const rule = await prisma.recurringExpense.findUniqueOrThrow({
      where: { debtId: debt.id },
    });
    expect(rule).toMatchObject({
      kind: 'installment',
      accountId: card.id,
      installmentsTotal: 6,
    });
    expect(iso(rule.startDate)).toBe('2026-07-07');

    // The movement can be its whole purchase (it fits) or an installment.
    const options = await cardInstallments.linkOptions(userId, purchase.id);
    expect(options.suggestedDebtId).toBe(debt.id);
    expect(options.suggestedOccurrenceId).toBeUndefined();
    expect(options.plans[0]).toMatchObject({
      canLinkPurchase: true,
      purchaseFits: true,
    });

    const linked = await cardInstallments.linkPurchase(
      userId,
      debt.id,
      purchase.id,
    );
    expect(linked.purchaseTransactionId).toBe(purchase.id);
    const after = await cardInstallments.linkOptions(userId, purchase.id);
    expect(after.linked).toMatchObject({ debtId: debt.id, purchase: true });
    expect(after.plans[0].installments).toEqual([]);

    // Its installments are billed by the card: no movement can pay one.
    const open = await prisma.recurringOccurrence.findFirst({
      where: { recurringExpenseId: rule.id, status: OccurrenceStatus.upcoming },
    });
    const charge = await prisma.transaction.create({
      data: {
        userId,
        accountId: card.id,
        type: TransactionType.expense,
        amount: 1000,
        balanceEffect: -1000,
        currency: 'MXN',
        txnDate: d('2026-12-07'),
        description: 'LIVERPOOL 06 DE 06',
        source: TransactionSource.manual,
      },
    });
    if (open) {
      await expect(links.link(userId, open.id, charge.id)).rejects.toThrow(
        ConflictError,
      );
    }
    // On its cut-off the card bills it (paid without a movement).
    const billedNow = await cardInstallments.billInstallments(
      prisma,
      debt.id,
      d('2026-12-31'),
    );
    expect(billedNow).toBe(6 - billed);
    const done = await debts.findById(debt.id, userId);
    expect(done.remainingBalance).toBe(0);
    expect(done.status).toBe('paid_off');

    // With interest: given by its rate.
    const withInterest = await loans.create(userId, {
      name: 'Laptop 12 meses',
      kind: DebtKind.loan,
      loanType: LoanType.card_installments,
      principal: 12_000,
      installmentsTotal: 12,
      interestMode: LoanInterestMode.rate,
      interestRateAnnual: 30,
      startDate: d('2026-11-01'),
      linkedAccountId: card.id,
      installmentsPaid: 0,
    });
    expect(withInterest.totalToRepay).toBeGreaterThan(12_000);
    await expect(
      loans.create(userId, {
        name: 'Sin tarjeta',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 1000,
        installmentsTotal: 3,
        startDate: d('2026-11-01'),
        linkedAccountId: debitId,
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('card purchase in installments: every installment stored, typed ones, and changing one or the next ones', async () => {
    const card = await prisma.account.create({
      data: {
        userId,
        type: AccountType.credit,
        name: 'Tarjeta calendario',
        currency: 'MXN',
        balanceCurrent: 0,
        creditCardTerms: { create: { statementDay: 16, paymentDueDay: 9 } },
      },
    });
    const occurrencesOf = async (debtId: string) =>
      (
        await prisma.recurringOccurrence.findMany({
          where: { recurringExpense: { debtId } },
          orderBy: { dueDate: 'asc' },
        })
      ).map((o) => [iso(o.dueDate), Number(o.expectedAmount), o.status]);

    // Typed days go to the cut-off that bills them (the 16th): the
    // purchase day to its cycle's, the 17th to the next one's.
    const typed = await loans.create(userId, {
      name: 'Audífonos',
      kind: DebtKind.loan,
      loanType: LoanType.card_installments,
      principal: 998,
      installmentsTotal: 3,
      startDate: d('2027-03-07'),
      linkedAccountId: card.id,
      installmentsPaid: 0,
      installmentSchedule: [
        { dueDate: d('2027-03-07'), amount: 332.66 },
        { dueDate: d('2027-04-17'), amount: 332.66 },
        { dueDate: d('2027-05-17'), amount: 332.68 },
      ],
    });
    expect(typed.totalToRepay).toBe(998);
    expect(typed.dueDate && iso(typed.dueDate)).toBe('2027-06-16');
    expect(await occurrencesOf(typed.id)).toEqual([
      ['2027-03-16', 332.66, 'upcoming'],
      ['2027-05-16', 332.66, 'upcoming'],
      ['2027-06-16', 332.68, 'upcoming'],
    ]);
    await expect(
      loans.create(userId, {
        name: 'Desordenada',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 100,
        installmentsTotal: 2,
        startDate: d('2027-03-07'),
        linkedAccountId: card.id,
        installmentSchedule: [
          { dueDate: d('2027-04-07'), amount: 50 },
          { dueDate: d('2027-03-08'), amount: 50 },
        ],
      }),
    ).rejects.toThrow(ValidationError);

    // On the cut-offs, every installment stored (not only the next ones).
    const plan = await loans.create(userId, {
      name: 'Bocina',
      kind: DebtKind.loan,
      loanType: LoanType.card_installments,
      principal: 1200,
      installmentsTotal: 12,
      startDate: d('2027-03-01'),
      linkedAccountId: card.id,
      installmentsPaid: 0,
    });
    const stored = await occurrencesOf(plan.id);
    expect(stored).toHaveLength(12);
    expect(stored[0]).toEqual(['2027-03-16', 100, 'upcoming']);
    expect(stored[11]).toEqual(['2028-02-16', 100, 'upcoming']);

    // The first one moves alone (to its cut-off); the second moves the
    // next ones to the following cut-offs.
    const [first, second] = await prisma.recurringOccurrence.findMany({
      where: { recurringExpense: { debtId: plan.id } },
      orderBy: { dueDate: 'asc' },
      take: 2,
    });
    await cardInstallments.updateInstallment(userId, {
      occurrenceId: first.id,
      dueDate: d('2027-03-01'),
      amount: 150,
    });
    const moved = await cardInstallments.updateInstallment(userId, {
      occurrenceId: second.id,
      dueDate: d('2027-04-17'),
      shiftFollowing: true,
    });
    const after = await occurrencesOf(plan.id);
    expect(after[0]).toEqual(['2027-03-16', 150, 'upcoming']);
    expect(after[1][0]).toBe('2027-05-16');
    expect(after[11][0]).toBe('2028-03-16');
    expect(moved.totalToRepay).toBe(1250);
    expect(moved.dueDate && iso(moved.dueDate)).toBe('2028-03-16');
    // A payment due date (the 9th) means the cut-off it pays.
    await cardInstallments.updateInstallment(userId, {
      occurrenceId: second.id,
      dueDate: d('2027-05-09'),
    });
    expect((await occurrencesOf(plan.id))[1][0]).toBe('2027-04-16');
    // Before the purchase, or onto the next one: refused.
    await expect(
      cardInstallments.updateInstallment(userId, {
        occurrenceId: first.id,
        dueDate: d('2027-02-01'),
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      cardInstallments.updateInstallment(userId, {
        occurrenceId: first.id,
        dueDate: d('2027-04-17'),
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('keeps every amount of a purchase financing as a purchase, and joins a new one when asked', async () => {
    const terms = {
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      lenderName: 'DiDi Pay',
      interestMode: LoanInterestMode.total_amount,
      paymentFrequency: RecurringFrequency.semimonthly,
      firstPaymentDate: d('2026-12-15'),
    };
    const first = await loans.create(userId, {
      ...terms,
      name: 'Didi',
      description: 'Teclado',
      principal: 1_000,
      totalToRepay: 1_000,
      installmentsTotal: 2,
      startDate: d('2026-12-01'),
    });
    // The loan keeps no amount: its first purchase is one more charge.
    expect(first.principal).toBe(0);
    expect(first.charges).toHaveLength(1);
    expect(initial(first).description).toBe('Teclado');
    expect(initial(first).totalToRepay).toBe(1_000);
    expect(first.remainingBalance).toBe(1_000);

    // Same institution, ignoring accents and case.
    const candidates = await loans.mergeCandidates(userId, {
      loanType: LoanType.purchase_financing,
      lenderName: '  didi pay ',
    });
    expect(candidates.map((c) => c.id)).toContain(first.id);

    const merged = await loans.create(userId, {
      ...terms,
      name: 'Didi',
      description: 'Audífonos',
      principal: 400,
      totalToRepay: 400,
      installmentsTotal: 2,
      startDate: d('2026-12-05'),
      mergeIntoDebtId: first.id,
    });
    expect(merged.id).toBe(first.id);
    expect(merged.charges.map((c) => c.description).sort()).toEqual([
      'Audífonos',
      'Teclado',
    ]);
    expect(merged.remainingBalance).toBe(1_400);

    // Kept apart on purpose: the same name is allowed.
    const apart = await loans.create(userId, {
      ...terms,
      name: 'Didi',
      principal: 300,
      totalToRepay: 300,
      installmentsTotal: 1,
    });
    expect(apart.id).not.toBe(first.id);
    expect(apart.name).toBe('Didi');
  });

  it('splits a payment over scheduled payments, part of one, or as a free payment', async () => {
    const loan = await loans.create(userId, {
      name: 'Préstamo de Oscar',
      kind: DebtKind.loan,
      loanType: LoanType.personal,
      lenderName: 'Oscar',
      principal: 0,
    });
    await loans.addCharge(userId, {
      debtId: loan.id,
      date: d('2026-11-01'),
      description: 'Lavadora',
      principal: 900,
      installments: 3,
      firstPaymentDate: d('2026-12-01'),
      destination: DebtChargeDestination.purchase,
    });
    const open = () =>
      prisma.recurringOccurrence.findMany({
        where: {
          recurringExpense: { debtId: loan.id },
          status: { in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed] },
        },
        orderBy: { dueDate: 'asc' },
      });
    const [december, january] = await open();
    expect(Number(december.expectedAmount)).toBe(300);
    expect(january).toBeDefined();
    const pay = (amount: number, occurrenceIds: string[], surplus?: 'next') =>
      loans.recordPayment(userId, {
        debtId: loan.id,
        accountId: debitId,
        amount,
        date: d('2026-11-20'),
        occurrenceIds,
        surplus: surplus as never,
      });

    const paidOn = async (id: string) =>
      Number(
        (await prisma.recurringOccurrence.findUniqueOrThrow({ where: { id } }))
          .paidAmount,
      );

    // A free payment (abono): it goes to the oldest installment.
    expect((await pay(100, [])).remainingBalance).toBe(800);
    expect(await paidOn(december.id)).toBe(100);

    // Over two scheduled payments: their installments first, the second
    // stays paid in part.
    expect((await pay(450, [december.id, january.id])).remainingBalance).toBe(
      350,
    );
    const afterSplit = await open();
    expect(afterSplit.some((o) => o.id === december.id)).toBe(false);
    expect(await paidOn(january.id)).toBe(250);
    const row = (await tracking.schedule(userId, loan.id)).find(
      (s) => s.occurrenceId === january.id,
    );
    expect(row?.paidAmount).toBe(250);

    // What is left over goes to the next ones, oldest first.
    const more = await pay(200, [january.id], 'next');
    expect(more.remainingBalance).toBe(150);
    expect((await open()).some((o) => o.id === january.id)).toBe(false);
    expect((await open())[0]?.paidAmount.toString()).toBe('150');
  });

  describe('paying a lender', () => {
    let lender: LenderPaymentsService;
    let reminders: LoanRemindersService;
    let contactId: string;
    let first: Awaited<ReturnType<LoansService['create']>>;
    let second: Awaited<ReturnType<LoansService['create']>>;

    beforeAll(async () => {
      lender = moduleRef.get(LenderPaymentsService);
      reminders = moduleRef.get(LoanRemindersService);
      contactId = (
        await prisma.contact.create({ data: { userId, name: 'Oscar Lender' } })
      ).id;
      // $2,000 without a deadline, then $1,000 by Dec 15.
      first = await loans.create(userId, {
        name: 'Préstamo de Oscar Lender',
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        lenderContactId: contactId,
        principal: 2_000,
        startDate: d('2026-11-01'),
        destination: DebtChargeDestination.deposit,
        depositAddsToBalance: false,
      });
      await loans.addCharge(userId, {
        debtId: first.id,
        date: d('2026-11-10'),
        description: 'Renta',
        principal: 1_000,
        dueDate: d('2026-12-15'),
        destination: DebtChargeDestination.deposit,
        depositAddsToBalance: false,
      });
      // A washing machine on their card: 3 months on day 31 from January.
      second = await loans.create(userId, {
        name: 'Tarjeta de Oscar Lender',
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        lenderContactId: contactId,
        principal: 600,
        description: 'Lavadora',
        startDate: d('2026-12-01'),
        destination: DebtChargeDestination.purchase,
        lendingMethod: LendingMethod.credit_card,
        initialTerms: {
          installments: 3,
          paymentDay: 31,
          firstPaymentDate: d('2027-01-01'),
        },
      });
    });

    const items = () => lender.items(userId, { contactId });
    const itemOf = async (
      pred: (i: {
        description?: string;
        number: number;
        dueDate?: Date;
      }) => boolean,
    ) => (await items()).loans.flatMap((l) => l.items).find(pred)!;

    it('lists everything owed to the person, dated first, undated last', async () => {
      const view = await items();
      expect(view.lenderName).toBe('Oscar Lender');
      expect(view.totalDue).toBe(3_600);
      const all = view.loans.flatMap((l) => l.items);
      expect(
        all.map((i) => [
          i.description ?? null,
          i.dueDate ? iso(i.dueDate) : null,
          i.due,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [null, null, 2_000],
          ['Renta', '2026-12-15', 1_000],
          ['Lavadora', '2027-01-31', 200],
          ['Lavadora', '2027-02-28', 200],
          ['Lavadora', '2027-03-31', 200],
        ]),
      );
      const deadline = await prisma.recurringOccurrence.findMany({
        where: { recurringExpense: { debtId: first.id } },
      });
      expect(deadline.map((o) => iso(o.dueDate))).toEqual(['2026-12-15']);
    });

    it('one payment pays two loans: one movement, one debt payment each', async () => {
      const lav1 = await itemOf(
        (i) => i.description === 'Lavadora' && i.number === 1,
      );
      const renta = await itemOf((i) => i.description === 'Renta');
      const before = await expenses();
      const result = await lender.record(userId, {
        contactId,
        accountId: debitId,
        amount: 1_200,
        date: d('2026-12-10'),
        itemIds: [renta.id, lav1.id],
      });
      expect(await expenses()).toBe(before + 1);
      const payments = await prisma.debtPayment.findMany({
        where: { transactionId: result.transactionId },
      });
      expect(payments.map((p) => [p.debtId, Number(p.amount)]).sort()).toEqual(
        [
          [first.id, 1_000],
          [second.id, 200],
        ].sort(),
      );
      const deadline = await prisma.recurringOccurrence.findFirstOrThrow({
        where: { recurringExpense: { debtId: first.id } },
      });
      expect(deadline.status).toBe(OccurrenceStatus.paid);
      expect((await items()).totalDue).toBe(2_400);
    });

    it('what is left goes to the chosen receiver, paid in part, picked later', async () => {
      const lav2 = await itemOf(
        (i) => i.description === 'Lavadora' && i.number === 2,
      );
      const undated = await itemOf((i) => !i.dueDate);
      await expect(
        lender.record(userId, {
          contactId,
          accountId: debitId,
          amount: 500,
          date: d('2026-12-11'),
          itemIds: [lav2.id],
        }),
      ).rejects.toMatchObject({
        extensions: {
          code: 'LENDER_PAYMENT_SPLIT',
          reason: 'needsReceiver',
          leftover: 300,
        },
      });
      await expect(
        lender.record(userId, {
          contactId,
          accountId: debitId,
          amount: 2_300,
          date: d('2026-12-11'),
          itemIds: [lav2.id],
          receiverId: undated.id,
        }),
      ).rejects.toMatchObject({ extensions: { reason: 'receiverOverflow' } });

      await lender.record(userId, {
        contactId,
        accountId: debitId,
        amount: 500,
        date: d('2026-12-11'),
        itemIds: [lav2.id],
        receiverId: undated.id,
      });
      const partial = await itemOf((i) => !i.dueDate);
      expect([partial.paid, partial.due]).toEqual([300, 1_700]);

      await lender.record(userId, {
        contactId,
        accountId: debitId,
        amount: 1_700,
        date: d('2026-12-12'),
        itemIds: [partial.id],
      });
      expect(
        (await items()).loans.flatMap((l) => l.items).map((i) => i.id),
      ).not.toContain(partial.id);
      expect((await debts.findById(first.id, userId)).remainingBalance).toBe(0);
    });

    it("refuses another user's lender and more than is owed", async () => {
      const other = await prisma.user.create({
        data: { name: 'Other', email: `other-${Date.now()}@test.local` },
      });
      await expect(
        lender.items(other.id, { contactId }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        lender.record(userId, {
          contactId,
          accountId: debitId,
          amount: 10_000,
          date: d('2026-12-12'),
          itemIds: [],
        }),
      ).rejects.toBeInstanceOf(DebtOverpaymentError);
    });

    it('reminds the day before and on the day, once each', async () => {
      expect(await reminders.remind('2027-03-30')).toBe(1);
      expect(await reminders.remind('2027-03-30')).toBe(0);
      expect(await reminders.remind('2027-03-31')).toBe(1);
      const sent = await prisma.notification.findMany({
        where: { userId, type: 'debt_due' },
      });
      expect(sent.map((n) => n.relatedEntityId).sort()).toEqual([
        `${second.id}:2027-03-31:before`,
        `${second.id}:2027-03-31:today`,
      ]);
    });
  });

  describe('lender payments: movements, linking and reopening', () => {
    let lender: LenderPaymentsService;
    let transactions: TransactionsService;
    let contactId: string;
    let loanA: Awaited<ReturnType<LoansService['create']>>;
    let loanB: Awaited<ReturnType<LoansService['create']>>;
    let firstMovement: string;

    beforeAll(async () => {
      lender = moduleRef.get(LenderPaymentsService);
      transactions = moduleRef.get(TransactionsService);
      contactId = (
        await prisma.contact.create({ data: { userId, name: 'Ana Lender' } })
      ).id;
      // $1,000 by Dec 20, then $500 without a deadline.
      loanA = await loans.create(userId, {
        name: 'Préstamo de Ana',
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        lenderContactId: contactId,
        principal: 1_000,
        startDate: d('2026-11-20'),
        destination: DebtChargeDestination.deposit,
        depositAddsToBalance: false,
        initialTerms: { dueDate: d('2026-12-20') },
      });
      await loans.addCharge(userId, {
        debtId: loanA.id,
        date: d('2026-11-25'),
        description: 'Comida',
        principal: 500,
        destination: DebtChargeDestination.deposit,
        depositAddsToBalance: false,
      });
      // A TV on her card: 3 × $300 on day 10 from December.
      loanB = await loans.create(userId, {
        name: 'Tarjeta de Ana',
        kind: DebtKind.loan,
        loanType: LoanType.personal,
        lenderContactId: contactId,
        principal: 900,
        description: 'Tele',
        startDate: d('2026-11-28'),
        destination: DebtChargeDestination.purchase,
        lendingMethod: LendingMethod.credit_card,
        initialTerms: {
          installments: 3,
          paymentDay: 10,
          firstPaymentDate: d('2026-12-01'),
        },
      });
    });

    const all = async () =>
      (await lender.items(userId, { contactId })).loans.flatMap((l) => l.items);
    const find = async (
      pred: (i: {
        description?: string;
        number: number;
        dueDate?: Date;
      }) => boolean,
    ) => (await all()).find(pred)!;
    const tele = (n: number) =>
      find((i) => i.description === 'Tele' && i.number === n);
    const deadline = () => find((i) => !i.description && Boolean(i.dueDate));
    const undated = () => find((i) => i.description === 'Comida');
    const totalDue = async () =>
      (await lender.items(userId, { contactId })).totalDue;
    const expense = (amount: number, day = '2026-12-05') =>
      prisma.transaction.create({
        data: {
          userId,
          accountId: debitId,
          type: TransactionType.expense,
          amount,
          balanceEffect: -amount,
          currency: 'MXN',
          txnDate: d(day),
          description: 'Transferencia a Ana',
          source: TransactionSource.manual,
        },
      });
    const dueOf = async (id: string) =>
      (await all()).find((i) => i.id === id)?.due ?? 0;

    it("a movement paying two loans lists each one's items", async () => {
      expect(await totalDue()).toBe(2_400);
      const result = await lender.record(userId, {
        contactId,
        accountId: debitId,
        amount: 1_300,
        date: d('2026-12-04'),
        itemIds: [(await deadline()).id, (await tele(1)).id],
      });
      firstMovement = result.transactionId;
      const paid = await transactions.findLoanPayments(firstMovement, userId);
      expect(
        paid
          .map((p) => [
            p.debtId,
            p.lenderName,
            p.amount,
            p.items!.map((i) => [
              i.description ?? null,
              i.number,
              i.of,
              i.dueDate ? iso(i.dueDate) : null,
              i.amount,
            ]),
          ])
          .sort(),
      ).toEqual(
        [
          [loanA.id, 'Ana Lender', 1_000, [[null, 1, 1, '2026-12-20', 1_000]]],
          [loanB.id, 'Ana Lender', 300, [['Tele', 1, 3, '2026-12-10', 300]]],
        ].sort(),
      );
      const single = await transactions.findLoanPayment(firstMovement, userId);
      expect(single?.debtId).toBeDefined();
      expect(await totalDue()).toBe(1_100);
    });

    it('links an existing expense: exactly one payment, else asks for a receiver', async () => {
      const before = await expenses();
      const exact = await expense(300);
      const second = await tele(2);
      await links.link(userId, second.id, exact.id);
      expect(await dueOf(second.id)).toBe(0);
      const payment = await prisma.debtPayment.findFirstOrThrow({
        where: { transactionId: exact.id },
      });
      expect([payment.debtId, Number(payment.amount)]).toEqual([loanB.id, 300]);
      const linked = await prisma.transaction.findUniqueOrThrow({
        where: { id: exact.id },
        include: { category: true },
      });
      expect(linked.category?.key).toBeTruthy();
      await expect(links.link(userId, second.id, exact.id)).rejects.toThrow();

      const short = await expense(250);
      const third = await tele(3);
      await expect(
        links.link(userId, third.id, short.id),
      ).rejects.toMatchObject({
        extensions: {
          code: 'LENDER_PAYMENT_SPLIT',
          reason: 'needsReceiver',
          leftover: -50,
        },
      });

      // In "Pagar a Ana" with that movement: the third, the rest to the food.
      const more = await expense(400);
      const food = await undated();
      await lender.record(userId, {
        contactId,
        transactionId: more.id,
        itemIds: [third.id],
        receiverId: food.id,
      });
      expect(await dueOf(third.id)).toBe(0);
      expect(await dueOf(food.id)).toBe(400);
      // No new movement was made.
      expect(await expenses()).toBe(before + 3);
      await expect(
        lender.record(userId, {
          contactId,
          transactionId: more.id,
          itemIds: [food.id],
        }),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(await totalDue()).toBe(400);
    });

    it("reopens a payment and moves its money to another of the person's payments", async () => {
      const first = await prisma.debtChargeInstallment.findFirstOrThrow({
        where: { charge: { debtId: loanB.id }, number: 1 },
      });
      const food = await undated();
      // Only $400 fit on the food: the TV's $300 do.
      await expect(
        lender.reopen(userId, { itemId: first.id, receiverId: food.id }),
      ).resolves.toMatchObject({ moved: 300 });
      expect(await dueOf(first.id)).toBe(300);
      expect(await dueOf(food.id)).toBe(100);
      expect(await totalDue()).toBe(400);
      // The first movement now pays $1,300 of loan A and nothing of B.
      const onFirst = await prisma.debtPayment.findMany({
        where: { transactionId: firstMovement },
      });
      expect(onFirst.map((p) => [p.debtId, Number(p.amount)])).toEqual([
        [loanA.id, 1_300],
      ]);

      // Too much for the receiver: pick another one too.
      const second = await prisma.debtChargeInstallment.findFirstOrThrow({
        where: { charge: { debtId: loanB.id }, number: 2 },
      });
      await expect(
        lender.reopen(userId, { itemId: second.id, receiverId: food.id }),
      ).rejects.toMatchObject({
        extensions: { reason: 'receiverOverflow', leftover: 200 },
      });
      const options = await lender.reopenOptions(userId, second.id);
      expect(options.freed).toBe(300);
      expect(options.reopenedIds).toEqual([second.id]);
      expect(
        options.receivers.loans.flatMap((l) => l.items).map((i) => i.id),
      ).not.toContain(second.id);

      // Nothing chosen: oldest first (the first TV installment).
      await lender.reopen(userId, { itemId: second.id });
      expect(await dueOf(second.id)).toBe(300);
      expect(await dueOf(first.id)).toBe(0);
      expect(await totalDue()).toBe(400);
      const balanceB = (await debts.findById(loanB.id, userId))
        .remainingBalance;
      expect(balanceB).toBe(300);
    });

    it('reopening a paid personal loan payment the old way points to the new one', async () => {
      const occurrence = await prisma.recurringOccurrence.findFirstOrThrow({
        where: {
          recurringExpense: { debtId: loanA.id },
          status: OccurrenceStatus.paid,
        },
      });
      await expect(
        recurring.reopenOccurrence(occurrence.id, userId),
      ).rejects.toMatchObject({
        extensions: { code: 'LENDER_REOPEN_REQUIRED' },
      });
      // $1,000 don't fit in what else is owed ($400).
      await expect(
        lender.reopen(userId, { itemId: occurrence.id }),
      ).rejects.toMatchObject({
        extensions: { reason: 'nothingToReceive', leftover: 1_000 },
      });
      await loans.addCharge(userId, {
        debtId: loanA.id,
        date: d('2026-12-02'),
        description: 'Viaje',
        principal: 1_000,
        destination: DebtChargeDestination.deposit,
        depositAddsToBalance: false,
      });
      // From the scheduled payment: that date's installments reopen; the
      // money fills the TV's second, the rest goes to the trip.
      const trip = await find((i) => i.description === 'Viaje');
      const result = await lender.reopen(userId, {
        itemId: occurrence.id,
        itemIds: [(await tele(2)).id],
        receiverId: trip.id,
      });
      expect(result.moved).toBe(1_000);
      const reopened = await prisma.recurringOccurrence.findUniqueOrThrow({
        where: { id: occurrence.id },
      });
      expect(reopened.status).not.toBe(OccurrenceStatus.paid);
      expect(await dueOf(result.reopenedIds[0])).toBe(1_000);
      expect(await dueOf(trip.id)).toBe(300);
      expect(await totalDue()).toBe(1_400);
    });

    it('pays in months only with the lender credit card', async () => {
      await expect(
        loans.addCharge(userId, {
          debtId: loanA.id,
          date: d('2026-12-01'),
          principal: 600,
          installments: 3,
          paymentDay: 5,
          lendingMethod: LendingMethod.cash,
          destination: DebtChargeDestination.deposit,
          depositAddsToBalance: false,
        }),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        loans.addCharge(userId, {
          debtId: loanA.id,
          date: d('2026-12-01'),
          principal: 600,
          installments: 3,
          paymentDay: 5,
          destination: DebtChargeDestination.deposit,
          depositAddsToBalance: false,
        }),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        loans.create(userId, {
          name: 'Otro de Ana',
          kind: DebtKind.loan,
          loanType: LoanType.personal,
          lenderContactId: contactId,
          principal: 600,
          startDate: d('2026-12-01'),
          destination: DebtChargeDestination.deposit,
          depositAddsToBalance: false,
          lendingMethod: LendingMethod.transfer,
          initialTerms: { installments: 3, paymentDay: 5 },
        }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  it('breaks down a purchase financing with one purchase by rate', async () => {
    const loan = await loans.create(userId, {
      name: 'Kueski laptop',
      kind: DebtKind.loan,
      loanType: LoanType.purchase_financing,
      lenderName: 'Kueski Pay',
      principal: 3_000,
      interestMode: LoanInterestMode.rate,
      interestRateAnnual: 60,
      includesVat: true,
      installmentsTotal: 3,
      paymentFrequency: RecurringFrequency.monthly,
      firstPaymentDate: d('2026-12-10'),
      startDate: d('2026-11-20'),
    });
    const schedule = await tracking.schedule(userId, loan.id);
    expect(schedule).toHaveLength(3);
    expect(
      schedule.every((s) => s.interest != null && s.principal != null),
    ).toBe(true);
    expect(
      Math.round(schedule.reduce((sum, s) => sum + (s.principal ?? 0), 0)),
    ).toBe(3_000);

    // Two purchases: no single table to read it from.
    await loans.addCharge(userId, {
      debtId: loan.id,
      date: d('2026-11-21'),
      principal: 500,
      installments: 2,
      destination: DebtChargeDestination.purchase,
    });
    expect(
      (await tracking.schedule(userId, loan.id)).every(
        (s) => s.interest == null,
      ),
    ).toBe(true);
  });
});
