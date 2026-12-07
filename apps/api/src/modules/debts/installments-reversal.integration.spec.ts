// A card purchase moved to installments (paso a meses) against a real,
// throwaway database (migrated with `prisma migrate deploy`). Skipped unless
// LOANS_TEST_DATABASE_URL is set:
//   LOANS_TEST_DATABASE_URL=postgresql://…/finnit_loans_check pnpm jest installments-reversal.integration
import { Test, TestingModule } from '@nestjs/testing';
import {
  AccountType,
  DebtKind,
  LoanType,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { DebtsService } from './debts.service';
import { LoansService } from './loans.service';
import { LoanTrackingService } from './loan-tracking.service';
import { LoanLinksService } from './loan-links.service';
import { CardInstallmentsService } from './card-installments.service';
import { LenderPaymentsService } from './lender-payments.service';
import { InstallmentsReversalService } from './installments-reversal.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { RecurringSuggestionsService } from '../recurring-expenses/suggestions/recurring-suggestions.service';
import { TransactionsService } from '../transactions/transactions.service';
import { ContactsService } from '../contacts/contacts.service';
import { AiModelsService } from '../ai/ai-models.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import { MerchantRulesService } from '../categorization/merchant-rules.service';
import { CreditCardsService } from '../credit-cards/credit-cards.service';
import { ReportsService } from '../reports/reports.service';
import { countedInTotalsWhere } from '../categories/category-scope';
import { ConflictError } from '../../common/exceptions/graphql-error.exception';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const DATABASE_URL = process.env.LOANS_TEST_DATABASE_URL;

(DATABASE_URL ? describe : describe.skip)(
  'installments reversal (integration)',
  () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let loans: LoansService;
    let reversals: InstallmentsReversalService;
    let cards: CreditCardsService;
    let reports: ReportsService;
    let userId: string;
    let categoryId: string;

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
          LenderPaymentsService,
          InstallmentsReversalService,
          RecurringExpensesService,
          RecurringSuggestionsService,
          TransactionsService,
          ContactsService,
          CreditCardsService,
          ReportsService,
          {
            provide: AiModelsService,
            useValue: { extractFromText: jest.fn() },
          },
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
      prisma = moduleRef.get(PrismaService);
      await prisma.$connect();
      loans = moduleRef.get(LoansService);
      reversals = moduleRef.get(InstallmentsReversalService);
      cards = moduleRef.get(CreditCardsService);
      reports = moduleRef.get(ReportsService);
      const user = await prisma.user.create({
        data: { name: 'MSI check', email: `msi-${Date.now()}@test.local` },
      });
      userId = user.id;
      const category = await prisma.category.create({
        data: { userId, name: 'Regalos' },
      });
      categoryId = category.id;
    });

    afterAll(async () => {
      await prisma.$disconnect();
      await moduleRef.close();
    });

    const newCard = (balance: number) =>
      prisma.account.create({
        data: {
          userId,
          type: AccountType.credit,
          name: `Explora ${balance}`,
          currency: 'MXN',
          balanceCurrent: balance,
          creditCardTerms: { create: { statementDay: 7, paymentDueDay: 27 } },
        },
      });

    const movement = (
      accountId: string,
      type: TransactionType,
      amount: number,
      day: string,
      text: string,
    ) =>
      prisma.transaction.create({
        data: {
          userId,
          accountId,
          type,
          amount,
          balanceEffect: type === TransactionType.expense ? -amount : amount,
          currency: 'MXN',
          txnDate: d(day),
          description: text,
          merchantName: text,
          source: TransactionSource.imported,
          categoryId: type === TransactionType.expense ? categoryId : null,
        },
      });

    const occurrencesOf = (debtId: string) =>
      prisma.recurringOccurrence.findMany({
        where: { recurringExpense: { debtId } },
        orderBy: { dueDate: 'asc' },
      });

    it("the user's case: the bank's credit and first installment after a sync", async () => {
      // Purchase 5,098 on the cut-off day; the bank returns it 2 days later
      // and charges the first installment (1,699.33).
      const card = await newCard(-1699.33);
      const purchase = await movement(
        card.id,
        TransactionType.expense,
        5098,
        '2026-06-07',
        'TAF FORUM TLAQUETEN',
      );
      const plan = await loans.create(userId, {
        name: 'Regalo mamá',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 5098,
        installmentsTotal: 3,
        startDate: d('2026-06-07'),
        linkedAccountId: card.id,
        purchaseTransactionId: purchase.id,
      });
      expect(plan.reversalTransactionId).toBeUndefined();

      const credit = await movement(
        card.id,
        TransactionType.adjustment,
        5098,
        '2026-06-09',
        'TAF FORUM TLAQUETEN 0101121Q0',
      );
      const installment = await movement(
        card.id,
        TransactionType.expense,
        1699.33,
        '2026-06-09',
        'TAF FORUM TLAQUETEN 01',
      );

      // Before linking, the credit pays the cycle and both expenses count.
      const before = await cards.period(userId, card.id, '2026-06-07');
      expect(before?.paid).toBe(5098);
      const juneBefore = await reports.getMonthlyReport(userId, 2026, 6);
      expect(juneBefore.totalExpenses).toBeCloseTo(5098 + 1699.33, 2);

      expect(
        await reversals.linkSynced(userId, [credit.id, installment.id]),
      ).toBe(1);

      const linked = await prisma.debt.findUniqueOrThrow({
        where: { id: plan.id },
      });
      expect(linked.reversalTransactionId).toBe(credit.id);
      const [first, second] = await occurrencesOf(plan.id);
      expect(first.transactionId).toBe(installment.id);
      expect(second.transactionId).toBeNull();

      const period = await cards.period(userId, card.id, '2026-06-07');
      expect(period?.paid).toBe(0);
      expect(period?.noInterestPayment).toBeCloseTo(1699.33, 2);

      // The purchase leaves the totals; its installment counts.
      const counted = await prisma.transaction.aggregate({
        where: { userId, categoryId, AND: [countedInTotalsWhere()] },
        _sum: { amount: true },
      });
      expect(Number(counted._sum.amount)).toBeCloseTo(1699.33, 2);
      const june = await reports.getMonthlyReport(userId, 2026, 6);
      expect(june.totalExpenses).toBeCloseTo(1699.33, 2);

      const options = await reversals.options(userId, credit.id);
      expect(options.linked).toEqual({
        debtId: plan.id,
        debtName: 'Regalo mamá',
      });
      expect(options.suggestedKey).toBeNull();

      // Unlinked: the credit pays the card again; the installment stays.
      await reversals.unlink(userId, plan.id);
      const after = await cards.period(userId, card.id, '2026-06-07');
      expect(after?.paid).toBe(5098);
      expect((await occurrencesOf(plan.id))[0].transactionId).toBe(
        installment.id,
      );
    });

    it('creating a plan from an expense with its reversal links the installment', async () => {
      const card = await newCard(-1000);
      const expense = await movement(
        card.id,
        TransactionType.expense,
        3000,
        '2026-05-10',
        'LIVERPOOL',
      );
      const credit = await movement(
        card.id,
        TransactionType.adjustment,
        3000,
        '2026-05-12',
        'LIVERPOOL MSI',
      );
      const installment = await movement(
        card.id,
        TransactionType.expense,
        1000,
        '2026-05-12',
        'LIVERPOOL 01 DE 03',
      );

      const options = await reversals.options(userId, credit.id);
      expect(options).toMatchObject({ accountId: card.id, amount: 3000 });
      expect(options.suggestedKey).toBe(`purchase:${expense.id}`);
      expect(options.candidates[0]).toMatchObject({
        key: `purchase:${expense.id}`,
        debtId: null,
        purchaseTransactionId: expense.id,
        fits: true,
      });
      await expect(reversals.options(userId, expense.id)).rejects.toThrow(
        'Only a credit',
      );

      const plan = await loans.create(userId, {
        name: 'Pantalla',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 3000,
        installmentsTotal: 3,
        startDate: d('2026-05-10'),
        linkedAccountId: card.id,
        purchaseTransactionId: expense.id,
        reversalTransactionId: credit.id,
      });
      expect(plan.reversalTransactionId).toBe(credit.id);
      const [first] = await occurrencesOf(plan.id);
      // Charged with the reversal, before the cut-off that bills it.
      expect(first.transactionId).toBe(installment.id);
      // Reversed: the card never bills its installments without a movement.
      expect(
        await moduleRef
          .get(CardInstallmentsService)
          .billInstallments(prisma, plan.id, d('2026-12-31')),
      ).toBe(0);

      // The credit can't be the reversal of another plan.
      const other = await loans.create(userId, {
        name: 'Otra',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 500,
        installmentsTotal: 2,
        startDate: d('2026-05-11'),
        linkedAccountId: card.id,
      });
      await expect(reversals.link(userId, other.id, credit.id)).rejects.toThrow(
        ConflictError,
      );
    });

    it('a plan created after the credit finds its reversal and purchase', async () => {
      const card = await newCard(-800);
      const expense = await movement(
        card.id,
        TransactionType.expense,
        2400,
        '2026-04-02',
        'COSTCO',
      );
      const credit = await movement(
        card.id,
        TransactionType.adjustment,
        2400,
        '2026-04-04',
        'COSTCO MSI',
      );
      const plan = await loans.create(userId, {
        name: 'Costco',
        kind: DebtKind.loan,
        loanType: LoanType.card_installments,
        principal: 2400,
        installmentsTotal: 3,
        startDate: d('2026-04-02'),
        linkedAccountId: card.id,
      });
      expect(plan.reversalTransactionId).toBe(credit.id);
      expect(plan.purchaseTransactionId).toBe(expense.id);
    });
  },
);
