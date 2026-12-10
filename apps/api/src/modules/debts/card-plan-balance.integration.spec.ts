// A card purchase in installments put in the card's balance (cardBalance /
// setCardPlanBalance) against a real, throwaway database (migrated with
// `prisma migrate deploy`). Skipped unless LOANS_TEST_DATABASE_URL is set:
//   LOANS_TEST_DATABASE_URL=postgresql://…/finnit_loans_check pnpm jest card-plan-balance.integration
import { Test, TestingModule } from '@nestjs/testing';
import {
  AccountType,
  BankConnectionStatus,
  BankProvider,
  DebtKind,
  LoanType,
  OccurrenceStatus,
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
import { dayKey, statementOn } from '../credit-cards/credit-card-cycle';
import { localToday } from '../../common/utils/local-date.util';
import { CardPlanBalanceError } from '../../common/exceptions/graphql-error.exception';
import { CardPlanBalance, CreateDebtInput } from './dto/debt.dto';
import { CARD_PLAN_BALANCE_DESCRIPTION } from './card-plan-balance';

const DATABASE_URL = process.env.LOANS_TEST_DATABASE_URL;
const TERMS = { statementDay: 7, paymentDueDay: 27 };

(DATABASE_URL ? describe : describe.skip)(
  'card plans in the card balance (integration)',
  () => {
    let moduleRef: TestingModule;
    let prisma: PrismaService;
    let loans: LoansService;
    let plans: CardInstallmentsService;
    let cards: CreditCardsService;
    let userId: string;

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
      plans = moduleRef.get(CardInstallmentsService);
      cards = moduleRef.get(CreditCardsService);
      const user = await prisma.user.create({
        data: {
          name: 'MSI balance',
          email: `msi-bal-${Date.now()}@test.local`,
        },
      });
      userId = user.id;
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
          name: `Card ${balance} ${Math.random()}`,
          currency: 'MXN',
          balanceCurrent: balance,
          creditCardTerms: { create: TERMS },
        },
      });

    const msi = (
      cardId: string,
      cardBalance?: CardPlanBalance,
    ): CreateDebtInput => ({
      name: 'Pantalla',
      kind: DebtKind.loan,
      loanType: LoanType.card_installments,
      principal: 6000,
      installmentsTotal: 12,
      startDate: localToday(),
      linkedAccountId: cardId,
      cardBalance,
    });

    const balanceOf = async (accountId: string) =>
      Number(
        (await prisma.account.findUniqueOrThrow({ where: { id: accountId } }))
          .balanceCurrent,
      );

    it('included: the 10,000 owed already has the 6,000 left', async () => {
      const card = await newCard(-10000);
      const plan = await loans.create(
        userId,
        msi(card.id, CardPlanBalance.included),
      );
      expect(plan.cardBalanceFrom).toEqual(localToday());
      expect(await balanceOf(card.id)).toBe(-10000);
      expect(
        await prisma.transaction.count({ where: { accountId: card.id } }),
      ).toBe(0);

      const usage = await cards.creditUsage(userId, card.id);
      expect(usage).toMatchObject({
        used: 10000,
        installments: 6000,
        outside: 0,
      });
      // The open cycle: only its installment is due, not the whole 10,000 + 500.
      const cut = statementOn(dayKey(localToday()), TERMS);
      const period = await cards.period(userId, card.id, cut);
      expect(period?.pendingInstallments).toBe(0);
      expect(period?.deferredInstallments).toBe(5500);
    });

    it('add: an adjustment puts the 6,000 left on the card', async () => {
      const card = await newCard(-4000);
      await loans.create(userId, msi(card.id, CardPlanBalance.add));
      expect(await balanceOf(card.id)).toBe(-10000);
      const [adjustment] = await prisma.transaction.findMany({
        where: { accountId: card.id },
      });
      expect(adjustment).toMatchObject({
        type: TransactionType.adjustment,
        description: CARD_PLAN_BALANCE_DESCRIPTION,
      });
      expect(Number(adjustment.amount)).toBe(6000);
      expect(Number(adjustment.balanceEffect)).toBe(-6000);
    });

    it('refuses a card connected to a bank', async () => {
      const card = await newCard(-10000);
      const connection = await prisma.bankConnection.create({
        data: {
          userId,
          provider: BankProvider.syncfy,
          providerItemId: `item-${Date.now()}`,
          status: BankConnectionStatus.active,
        },
      });
      await prisma.linkedAccount.create({
        data: {
          bankConnectionId: connection.id,
          accountId: card.id,
          providerAccountId: `acc-${Date.now()}`,
        },
      });
      const error = await loans
        .create(userId, msi(card.id, CardPlanBalance.included))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CardPlanBalanceError);
      expect((error as CardPlanBalanceError).extensions.reason).toBe(
        'cardPlanBalanceNotAllowed',
      );
      expect(
        await prisma.debt.count({ where: { linkedAccountId: card.id } }),
      ).toBe(0);
    });

    it('setCardPlanBalance: an older plan bills its due installments', async () => {
      const card = await newCard(-10000);
      // Bought five months ago; nothing marked paid.
      const start = new Date(localToday());
      start.setUTCMonth(start.getUTCMonth() - 5);
      const created = await loans.create(userId, {
        ...msi(card.id),
        startDate: start,
        installmentsPaid: 0,
      });
      const due = await prisma.recurringOccurrence.count({
        where: {
          recurringExpense: { debtId: created.id },
          dueDate: { lte: localToday() },
          status: { in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed] },
        },
      });
      expect(due).toBeGreaterThan(0);

      const plan = await plans.setCardPlanBalance(
        userId,
        created.id,
        CardPlanBalance.included,
      );
      expect(plan.cardBalanceFrom).toEqual(localToday());
      expect(
        await prisma.recurringOccurrence.count({
          where: {
            recurringExpense: { debtId: created.id },
            dueDate: { lte: localToday() },
            status: {
              in: [OccurrenceStatus.upcoming, OccurrenceStatus.missed],
            },
          },
        }),
      ).toBe(0);
      expect(plan.remainingBalance).toBe(6000 - due * 500);
      await expect(
        plans.setCardPlanBalance(userId, created.id, CardPlanBalance.add),
      ).rejects.toBeInstanceOf(CardPlanBalanceError);
    });
  },
);
