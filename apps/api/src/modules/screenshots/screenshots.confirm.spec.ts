import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import {
  ImportedLineKind,
  ImportedLineStatus,
  ReceiptStatus,
} from '@finnit/database';

import { PrismaService } from '../../services/prisma.service';
import { LineMaterializerService } from '../statements/reconciliation/line-materializer.service';
import { ScreenshotPaymentsService } from './screenshot-payments.service';
import { ScreenshotsService } from './screenshots.service';

const userId = 'user-1';

const line = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  screenshotImportId: 'shot-1',
  accountId: 'card',
  kind: ImportedLineKind.charge,
  status: ImportedLineStatus.pending,
  amount: 219,
  currency: 'MXN',
  date: new Date('2026-12-08T00:00:00.000Z'),
  merchant: 'NETFLIX.COM',
  description: 'NETFLIX.COM',
  matchedOccurrenceId: 'occ-silent',
  matchedTransactionId: null,
  raw: { review: [], index: 0 },
  ...patch,
});

describe('ScreenshotsService.confirm', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let materializer: DeepMockProxy<LineMaterializerService>;
  let payments: DeepMockProxy<ScreenshotPaymentsService>;
  let service: ScreenshotsService;

  const lines = [
    line('l1', {
      raw: {
        review: [],
        index: 0,
        notes: 'Plan familiar',
        pays: { id: 'occ-netflix', suggested: true },
      },
    }),
    line('l2', {
      merchant: 'PRESTAMO TIA',
      raw: {
        review: [],
        index: 1,
        pays: { id: 'occ-loan', suggested: false },
      },
    }),
    line('l3', { merchant: 'OXXO', raw: { review: [], index: 2, pays: null } }),
  ];

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    materializer = mockDeep<LineMaterializerService>();
    payments = mockDeep<ScreenshotPaymentsService>();
    service = new ScreenshotsService(
      prisma,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      materializer,
      payments,
    );
    prisma.screenshotImport.findFirst
      // getOwned
      .mockResolvedValueOnce({
        id: 'shot-1',
        userId,
        accountId: 'card',
        status: ReceiptStatus.needs_review,
      } as never)
      // findById
      .mockResolvedValueOnce({
        id: 'shot-1',
        status: ReceiptStatus.confirmed,
        account: null,
        lines: [],
        rawExtraction: null,
      } as never);
    prisma.transaction.findMany.mockResolvedValue([]);
    prisma.importedTransaction.findMany
      .mockResolvedValueOnce(lines as never) // the lines
      .mockResolvedValueOnce(lines as never) // fresh, in the transaction
      .mockResolvedValueOnce(
        lines.map((l, i) => ({
          ...l,
          status: ImportedLineStatus.created,
          matchedTransactionId: `tx-${i + 1}`,
        })) as never,
      );
    prisma.$transaction.mockImplementation(((fn: (tx: unknown) => unknown) =>
      fn(prisma)) as never);
    materializer.materialize.mockResolvedValue({
      created: 3,
      balanceChange: -657,
      settledChange: 0,
      createdIds: ['tx-1', 'tx-2', 'tx-3'],
    });
    payments.describe.mockResolvedValue(new Map());
  });

  it('writes notes and pays the chosen payments with the new movements', async () => {
    payments.link.mockResolvedValue(new Map());

    await service.confirm('shot-1', userId);

    // The reconciliation's silent match never pays a new movement.
    const [, materialized] = materializer.materialize.mock.calls[0];
    expect(materialized.map((l) => l.matchedOccurrenceId)).toEqual([
      null,
      null,
      null,
    ]);
    expect(prisma.transaction.update).toHaveBeenCalledTimes(1);
    expect(prisma.transaction.update).toHaveBeenCalledWith({
      where: { id: 'tx-1' },
      data: { notes: 'Plan familiar' },
    });
    expect(payments.link).toHaveBeenCalledWith(userId, [
      { lineId: 'l1', transactionId: 'tx-1', occurrenceId: 'occ-netflix' },
      { lineId: 'l2', transactionId: 'tx-2', occurrenceId: 'occ-loan' },
    ]);
    expect(prisma.importedTransaction.update).not.toHaveBeenCalled();
  });

  it("keeps a movement that couldn't be linked and says why", async () => {
    payments.link.mockResolvedValue(
      new Map([['l2', 'needsReceiver' as const]]),
    );

    await service.confirm('shot-1', userId);

    expect(prisma.importedTransaction.update).toHaveBeenCalledWith({
      where: { id: 'l2' },
      data: {
        raw: expect.objectContaining({
          payFailed: 'needsReceiver',
          pays: { id: 'occ-loan', suggested: false },
        }),
      },
    });
  });
});
