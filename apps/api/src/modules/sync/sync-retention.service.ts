import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { PrismaService } from '../../services/prisma.service';

/** Deletions and pushed changes are kept this long. */
export const SYNC_RETENTION_DAYS = 90;

/**
 * Keeps the offline sync's bookkeeping from growing forever: deletions and
 * pushed changes older than the retention go away. A device whose cursor
 * is older than the deletions kept downloads everything again (`reset` in
 * syncChanges), so nothing deleted meanwhile stays on it.
 */
@Injectable()
export class SyncRetentionService {
  private readonly logger = new Logger(SyncRetentionService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('15 4 * * *', {
    name: 'sync-retention',
    timeZone: 'America/Mexico_City',
  })
  async cleanUp(): Promise<void> {
    try {
      const result = await this.run(new Date());
      this.logger.log(
        `Sync retention: ${result.tombstones} deletions, ${result.operations} pushed changes removed`,
      );
    } catch (error) {
      this.logger.error('Sync retention failed', error as Error);
    }
  }

  async run(now: Date): Promise<{ tombstones: number; operations: number }> {
    const cutoff = new Date(now.getTime() - SYNC_RETENTION_DAYS * 86_400_000);
    return this.prisma.inTransaction(async (tx) => {
      const [{ floor }] = await tx.$queryRaw<{ floor: string | null }[]>`
        SELECT max("syncTxid")::text AS floor FROM "SyncTombstone" WHERE "deletedAt" < ${cutoff}`;
      let tombstones = 0;
      if (floor !== null) {
        tombstones = await tx.$executeRaw`
          DELETE FROM "SyncTombstone" WHERE "syncTxid" <= ${floor}::bigint`;
        await tx.$executeRaw`
          UPDATE "SyncRetention"
          SET "tombstoneFloor" = GREATEST("tombstoneFloor", ${floor}::bigint), "updatedAt" = now()
          WHERE "id" = 1`;
      }
      // Deletions of users that no longer exist: nobody will pull them.
      tombstones += await tx.$executeRaw`
        DELETE FROM "SyncTombstone" t
        WHERE t."userId" IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u."id" = t."userId")`;
      const operations = await tx.$executeRaw`
        DELETE FROM "SyncOperation"
        WHERE "receivedAt" < ${cutoff} AND "status" <> 'PENDING'`;
      return { tombstones, operations };
    });
  }
}
