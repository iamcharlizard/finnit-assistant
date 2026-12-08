import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import {
  ImportedLineKind,
  ImportedLineStatus,
  OccurrenceStatus,
  RecurringTrackingMode,
} from '@finnit/database';

import {
  ConflictError,
  LenderPaymentSplitError,
} from '../../common/exceptions/graphql-error.exception';
import { PrismaService } from '../../services/prisma.service';
import { LoanLinksService } from '../debts/loan-links.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { ScreenshotPaymentsService } from './screenshot-payments.service';

const userId = 'user-1';
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const line = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  screenshotImportId: 'shot-1',
  kind: ImportedLineKind.charge,
  status: ImportedLineStatus.pending,
  amount: 219,
  date: day('2026-12-08'),
  merchant: 'NETFLIX.COM',
  description: 'NETFLIX.COM',
  matchedOccurrenceId: null,
  raw: { review: [], index: 0 },
  ...patch,
});

const payment = (patch: Record<string, unknown> = {}) => ({
  occurrenceId: 'occ-netflix-dec',
  dueDate: day('2026-12-09'),
  expectedAmount: 219,
  status: OccurrenceStatus.upcoming,
  transactionId: undefined,
  recurringExpense: {
    id: 'rec-netflix',
    name: 'Netflix',
    currency: 'MXN',
    accountId: undefined,
    merchantPattern: 'NETFLIX.COM',
    isVariableAmount: false,
    originalCurrency: undefined,
    debtId: undefined,
  },
  ...patch,
});

describe('ScreenshotPaymentsService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let recurring: DeepMockProxy<RecurringExpensesService>;
  let loanLinks: DeepMockProxy<LoanLinksService>;
  let service: ScreenshotPaymentsService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    recurring = mockDeep<RecurringExpensesService>();
    loanLinks = mockDeep<LoanLinksService>();
    prisma.screenshotImport.findUnique.mockResolvedValue({
      accountId: 'card',
      account: { currency: 'MXN' },
    } as never);
    prisma.debt.findMany.mockResolvedValue([]);
    recurring.upcomingPayments.mockResolvedValue([]);
    service = new ScreenshotPaymentsService(prisma, recurring, loanLinks);
  });

  /** What each line's `raw` became, by line id. */
  const written = () =>
    new Map(
      prisma.importedTransaction.update.mock.calls.map(([args]) => [
        (args.where as { id: string }).id,
        args.data.raw as { pays?: { id: string; suggested: boolean } },
      ]),
    );

  describe('suggest', () => {
    it('proposes the pending payment an expense line looks like', async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('l1'),
      ] as never);
      recurring.upcomingPayments.mockResolvedValue([payment()] as never);

      await service.suggest(userId, 'shot-1');

      expect(written().get('l1')?.pays).toEqual({
        id: 'occ-netflix-dec',
        suggested: true,
      });
      const [, range] = recurring.upcomingPayments.mock.calls[0];
      expect(range.from.toISOString().slice(0, 10)).toBe('2026-11-28');
      expect(range.to.toISOString().slice(0, 10)).toBe('2026-12-18');
    });

    it('never proposes the same payment for two lines', async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('l1'),
        line('l2', { date: day('2026-12-07') }),
      ] as never);
      recurring.upcomingPayments.mockResolvedValue([payment()] as never);

      await service.suggest(userId, 'shot-1');

      const raws = written();
      expect(raws.get('l1')?.pays?.id).toBe('occ-netflix-dec');
      expect(raws.has('l2')).toBe(false);
    });

    it("prefers the reconciliation's clear match", async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('l1', { matchedOccurrenceId: 'occ-netflix-nov' }),
      ] as never);
      recurring.upcomingPayments.mockResolvedValue([
        payment(),
        payment({
          occurrenceId: 'occ-netflix-nov',
          dueDate: day('2026-12-01'),
        }),
      ] as never);

      await service.suggest(userId, 'shot-1');

      expect(written().get('l1')?.pays?.id).toBe('occ-netflix-nov');
    });

    it('skips matched, income and undone lines, and payments chosen elsewhere', async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('matched', { status: ImportedLineStatus.matched }),
        line('income', { kind: ImportedLineKind.deposit }),
        line('undone', { raw: { review: [], index: 2, pays: null } }),
        line('chosen', {
          merchant: 'OTRA COSA',
          raw: {
            review: [],
            index: 3,
            pays: { id: 'occ-netflix-dec', suggested: false },
          },
        }),
        line('free'),
      ] as never);
      recurring.upcomingPayments.mockResolvedValue([payment()] as never);

      await service.suggest(userId, 'shot-1');

      // The only payment is already the "chosen" line's.
      expect(prisma.importedTransaction.update).not.toHaveBeenCalled();
    });

    it("drops a proposal when the line doesn't fit anymore", async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('l1', {
          kind: ImportedLineKind.deposit,
          raw: {
            review: [],
            index: 0,
            pays: { id: 'occ-netflix-dec', suggested: true },
          },
        }),
      ] as never);

      await service.suggest(userId, 'shot-1', ['l1']);

      expect(written().get('l1')?.pays).toBeUndefined();
      expect(written().has('l1')).toBe(true);
    });

    it("leaves out other accounts' payments and card-billed purchases", async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        line('l1'),
      ] as never);
      recurring.upcomingPayments.mockResolvedValue([
        payment({
          recurringExpense: {
            ...payment().recurringExpense,
            accountId: 'debit',
          },
        }),
        payment({
          occurrenceId: 'occ-msi',
          recurringExpense: {
            ...payment().recurringExpense,
            debtId: 'debt-msi',
          },
        }),
      ] as never);
      prisma.debt.findMany.mockResolvedValue([{ id: 'debt-msi' }] as never);

      await service.suggest(userId, 'shot-1');

      expect(prisma.importedTransaction.update).not.toHaveBeenCalled();
    });
  });

  describe('choose', () => {
    beforeEach(() => {
      prisma.recurringOccurrence.findFirst.mockResolvedValue({
        id: 'occ-1',
        status: OccurrenceStatus.upcoming,
        transactionId: null,
        recurringExpense: {
          debtId: null,
          trackingMode: RecurringTrackingMode.automatic,
        },
      } as never);
      prisma.importedTransaction.findMany.mockResolvedValue([]);
    });

    it('takes an open payment of the user', async () => {
      await expect(service.choose(userId, line('l1'), 'occ-1')).resolves.toBe(
        'occ-1',
      );
    });

    it('refuses one another line already pays', async () => {
      prisma.importedTransaction.findMany.mockResolvedValue([
        {
          raw: { review: [], index: 1, pays: { id: 'occ-1', suggested: true } },
        },
      ] as never);
      await expect(
        service.choose(userId, line('l1'), 'occ-1'),
      ).rejects.toBeInstanceOf(ConflictError);
    });
  });

  describe('link', () => {
    const items = [
      { lineId: 'l1', transactionId: 'tx-1', occurrenceId: 'occ-rec' },
      { lineId: 'l2', transactionId: 'tx-2', occurrenceId: 'occ-loan' },
    ];

    beforeEach(() => {
      prisma.recurringOccurrence.findFirst.mockImplementation(
        (args) =>
          ({
            recurringExpense: {
              debtId:
                (args as { where: { id: string } }).where.id === 'occ-loan'
                  ? 'debt-1'
                  : null,
            },
          }) as never,
      );
    });

    it("marks a recurring payment paid and links a loan's", async () => {
      const failed = await service.link(userId, items);

      expect(failed.size).toBe(0);
      expect(recurring.markOccurrencePaid).toHaveBeenCalledWith(
        'occ-rec',
        userId,
        'tx-1',
      );
      expect(loanLinks.link).toHaveBeenCalledWith(userId, 'occ-loan', 'tx-2');
    });

    it("keeps going when a personal loan's payment needs another receiver", async () => {
      loanLinks.link.mockRejectedValue(
        new LenderPaymentSplitError('needsReceiver', 50),
      );
      recurring.markOccurrencePaid.mockRejectedValueOnce(new Error('boom'));

      const failed = await service.link(userId, [
        ...items,
        { lineId: 'l3', transactionId: 'tx-3', occurrenceId: 'occ-rec' },
      ]);

      expect(failed.get('l1')).toBe('failed');
      expect(failed.get('l2')).toBe('needsReceiver');
      expect(failed.has('l3')).toBe(false);
    });
  });
});
