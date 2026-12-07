import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BankProvider } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { SyncfyClient } from '../bank-connections/syncfy/syncfy.client';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';

/** Days between the request and the purge; signing in meanwhile cancels it. */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

/** The moment a deletion requested at `now` is carried out. */
export function deletionDate(now: Date): Date {
  return new Date(now.getTime() + ACCOUNT_DELETION_GRACE_DAYS * 86_400_000);
}

/**
 * Deleting a user's account (Apple guideline 5.1.1(v)).
 *
 * `request` closes every session at once (tokenVersion) and schedules the
 * purge; bank syncs stop meanwhile. Signing in before `deleteAfter` cancels
 * it (AuthService.startSession). The daily job then erases everything: the
 * Syncfy user with its bank logins, every row (in an order that respects the
 * RESTRICT foreign keys) and the user's files in S3.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: S3StorageService,
    private readonly syncfy: SyncfyClient,
  ) {}

  async request(userId: string, now = new Date()): Promise<Date> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');
    if (user.isMaster) {
      throw new ValidationError(
        'La cuenta del administrador principal no se puede eliminar.',
      );
    }
    const deleteAfter = deletionDate(now);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          deletionRequestedAt: now,
          deleteAfter,
          // Ends every open session on every device.
          tokenVersion: { increment: 1 },
        },
      });
      // No more push to the user's phones.
      await tx.pushDevice.deleteMany({ where: { userId } });
    });
    this.logger.log(`Account deletion requested (${userId})`);
    return deleteAfter;
  }

  @Cron('45 4 * * *', {
    name: 'account-deletion',
    timeZone: 'America/Mexico_City',
  })
  async purgeDueJob(): Promise<void> {
    try {
      const { purged, failed } = await this.purgeDue(new Date());
      if (purged || failed) {
        this.logger.log(`Account deletion: ${purged} purged, ${failed} failed`);
      }
    } catch (error) {
      this.logger.error('Account deletion job failed', error as Error);
    }
  }

  async purgeDue(now: Date): Promise<{ purged: number; failed: number }> {
    const due = await this.prisma.user.findMany({
      where: { deleteAfter: { lte: now }, isMaster: false },
      select: { id: true },
    });
    let purged = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        await this.purge(id);
        purged += 1;
      } catch (error) {
        // Retried on the next run.
        failed += 1;
        this.logger.error(`Could not purge account ${id}`, error as Error);
      }
    }
    return { purged, failed };
  }

  /** Erases the user and everything they own. */
  async purge(userId: string): Promise<void> {
    // 1. Syncfy first: once the rows are gone nobody knows its user id. A
    //    failure stops here, so the next run tries again.
    const providerUsers = await this.prisma.bankProviderUser.findMany({
      where: { userId, provider: BankProvider.syncfy },
      select: { providerUserId: true },
    });
    for (const { providerUserId } of providerUsers) {
      await this.syncfy.deleteUser(providerUserId);
    }

    // 2. The files' keys, read before their rows go away.
    const keys = await this.fileKeys(userId);

    // 3. The rows. Most tables cascade from User; the RESTRICT keys
    //    (transfers and loan payments on a movement, movements on an
    //    account) and the user's own categories (SET NULL would turn them
    //    into global ones) go first.
    await this.prisma.$transaction(
      async (tx) => {
        const own = { userId };
        await tx.transfer.deleteMany({
          where: { OR: [{ fromTxn: own }, { toTxn: own }] },
        });
        await tx.debtPayment.deleteMany({ where: { debt: own } });
        await tx.transaction.deleteMany({ where: own });
        await tx.category.deleteMany({ where: own });
        // The advisor's rows keep RESTRICT keys to the user and to each
        // other: usage, then actions, messages and conversations. Quota
        // entries outlive deleted conversations but not the user.
        await tx.advisorQuotaEntry.deleteMany({ where: own });
        await tx.advisorUsage.deleteMany({ where: own });
        await tx.advisorAction.deleteMany({ where: own });
        await tx.advisorMessage.deleteMany({ where: own });
        await tx.advisorConversation.deleteMany({ where: own });
        // Support requests are kept with SET NULL for people without an
        // account; the user's own go with it, also those sent with their
        // email before signing in (or from another account's session).
        const account = await tx.user.findUnique({
          where: { id: userId },
          select: { email: true },
        });
        await tx.supportRequest.deleteMany({
          where: {
            OR: [
              own,
              ...(account?.email
                ? [
                    {
                      email: {
                        equals: account.email,
                        mode: 'insensitive' as const,
                      },
                    },
                  ]
                : []),
            ],
          },
        });
        await tx.user.delete({ where: { id: userId } });
        // Deletions recorded for the offline sync while the rows went:
        // no device of this user will pull them.
        await tx.syncTombstone.deleteMany({ where: own });
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    // 4. The files. A failure only leaves an orphaned object (logged).
    for (const key of keys) await this.storage.delete(key);
    this.logger.log(
      `Account purged (${userId}): ${keys.length} files, ${providerUsers.length} Syncfy users`,
    );
  }

  private async fileKeys(userId: string): Promise<string[]> {
    const [user, attachments, statements, receipts, screenshots] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { avatarKey: true },
        }),
        this.prisma.attachment.findMany({
          where: { transaction: { userId } },
          select: { fileKey: true },
        }),
        this.prisma.statementImport.findMany({
          where: { userId },
          select: { fileKey: true },
        }),
        this.prisma.receiptImport.findMany({
          where: { userId },
          select: { fileKey: true },
        }),
        this.prisma.screenshotImport.findMany({
          where: { userId },
          select: { fileKey: true },
        }),
      ]);
    return [
      user?.avatarKey,
      ...attachments.map((row) => row.fileKey),
      ...statements.map((row) => row.fileKey),
      ...receipts.map((row) => row.fileKey),
      ...screenshots.map((row) => row.fileKey),
    ].filter((key): key is string => Boolean(key));
  }
}
