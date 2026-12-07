import { mockDeep, type DeepMockProxy } from 'jest-mock-extended';
import { BankProvider } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { SyncfyClient } from '../bank-connections/syncfy/syncfy.client';
import { ValidationError } from '../../common/exceptions/graphql-error.exception';
import {
  AccountDeletionService,
  deletionDate,
} from './account-deletion.service';

describe('AccountDeletionService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let storage: { delete: jest.Mock };
  let syncfy: { deleteUser: jest.Mock };
  let service: AccountDeletionService;
  const now = new Date('2026-12-03T12:00:00Z');

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    storage = { delete: jest.fn().mockResolvedValue(undefined) };
    syncfy = { deleteUser: jest.fn().mockResolvedValue(undefined) };
    service = new AccountDeletionService(
      prisma,
      storage as unknown as S3StorageService,
      syncfy as unknown as SyncfyClient,
    );
    // Runs the transaction's work against the same mock.
    prisma.$transaction.mockImplementation(((work: (tx: unknown) => unknown) =>
      work(prisma)) as never);
  });

  describe('request', () => {
    it('schedules the purge in 30 days, ends every session and forgets the phones', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        isMaster: false,
      } as never);

      const deleteAfter = await service.request('u1', now);

      expect(deleteAfter).toEqual(new Date('2027-01-02T12:00:00Z'));
      expect(deleteAfter).toEqual(deletionDate(now));
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: {
          deletionRequestedAt: now,
          deleteAfter,
          tokenVersion: { increment: 1 },
        },
      });
      expect(prisma.pushDevice.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'u1' },
      });
    });

    it('refuses the master admin', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        isMaster: true,
      } as never);
      await expect(service.request('u1', now)).rejects.toBeInstanceOf(
        ValidationError,
      );
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.pushDevice.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('purge', () => {
    beforeEach(() => {
      prisma.bankProviderUser.findMany.mockResolvedValue([
        { providerUserId: 'syncfy-1' },
      ] as never);
      prisma.user.findUnique.mockResolvedValue({
        avatarKey: 'users/u1/avatars/a.jpg',
        email: 'Ada@Example.com',
      } as never);
      prisma.attachment.findMany.mockResolvedValue([
        { fileKey: 'users/u1/attachments/b.pdf' },
        { fileKey: null },
      ] as never);
      prisma.statementImport.findMany.mockResolvedValue([
        { fileKey: 'users/u1/statements/c.pdf' },
      ] as never);
      prisma.receiptImport.findMany.mockResolvedValue([] as never);
      prisma.screenshotImport.findMany.mockResolvedValue([
        { fileKey: 'users/u1/screenshots/d.png' },
      ] as never);
    });

    it('deletes Syncfy, then the rows in a safe order, then the files', async () => {
      const order: string[] = [];
      syncfy.deleteUser.mockImplementation(() => order.push('syncfy'));
      prisma.transfer.deleteMany.mockImplementation((() =>
        order.push('transfers')) as never);
      prisma.debtPayment.deleteMany.mockImplementation((() =>
        order.push('debtPayments')) as never);
      prisma.transaction.deleteMany.mockImplementation((() =>
        order.push('transactions')) as never);
      prisma.category.deleteMany.mockImplementation((() =>
        order.push('categories')) as never);
      prisma.advisorQuotaEntry.deleteMany.mockImplementation((() =>
        order.push('advisorQuotaEntries')) as never);
      prisma.advisorUsage.deleteMany.mockImplementation((() =>
        order.push('advisorUsage')) as never);
      prisma.advisorAction.deleteMany.mockImplementation((() =>
        order.push('advisorActions')) as never);
      prisma.advisorMessage.deleteMany.mockImplementation((() =>
        order.push('advisorMessages')) as never);
      prisma.advisorConversation.deleteMany.mockImplementation((() =>
        order.push('advisorConversations')) as never);
      prisma.supportRequest.deleteMany.mockImplementation((() =>
        order.push('supportRequests')) as never);
      prisma.user.delete.mockImplementation((() =>
        order.push('user')) as never);
      prisma.syncTombstone.deleteMany.mockImplementation((() =>
        order.push('tombstones')) as never);
      storage.delete.mockImplementation(() => order.push('file'));

      await service.purge('u1');

      expect(prisma.bankProviderUser.findMany).toHaveBeenCalledWith({
        where: { userId: 'u1', provider: BankProvider.syncfy },
        select: { providerUserId: true },
      });
      expect(syncfy.deleteUser).toHaveBeenCalledWith('syncfy-1');
      expect(order).toEqual([
        'syncfy',
        'transfers',
        'debtPayments',
        'transactions',
        'categories',
        'advisorQuotaEntries',
        'advisorUsage',
        'advisorActions',
        'advisorMessages',
        'advisorConversations',
        'supportRequests',
        'user',
        'tombstones',
        'file',
        'file',
        'file',
        'file',
      ]);
      expect(prisma.supportRequest.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { userId: 'u1' },
            { email: { equals: 'Ada@Example.com', mode: 'insensitive' } },
          ],
        },
      });
      for (const table of [
        prisma.advisorQuotaEntry,
        prisma.advisorUsage,
        prisma.advisorAction,
        prisma.advisorMessage,
        prisma.advisorConversation,
      ]) {
        expect(table.deleteMany).toHaveBeenCalledWith({
          where: { userId: 'u1' },
        });
      }
      expect(storage.delete.mock.calls.map(([key]) => key as string)).toEqual([
        'users/u1/avatars/a.jpg',
        'users/u1/attachments/b.pdf',
        'users/u1/statements/c.pdf',
        'users/u1/screenshots/d.png',
      ]);
    });

    it('keeps everything when Syncfy fails, so the next run retries', async () => {
      syncfy.deleteUser.mockRejectedValue(new Error('Syncfy down'));

      await expect(service.purge('u1')).rejects.toThrow('Syncfy down');
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(storage.delete).not.toHaveBeenCalled();
    });
  });

  it('purgeDue purges every due account and counts failures', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'u1' },
      { id: 'u2' },
    ] as never);
    const purge = jest
      .spyOn(service, 'purge')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('boom'));

    await expect(service.purgeDue(now)).resolves.toEqual({
      purged: 1,
      failed: 1,
    });
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { deleteAfter: { lte: now }, isMaster: false },
      select: { id: true },
    });
    expect(purge).toHaveBeenCalledTimes(2);
  });
});
