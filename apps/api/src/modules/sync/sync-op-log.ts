import type { PrismaService } from '../../services/prisma.service';
import { isUniqueViolation } from './sync-errors';
import type { SyncOp, SyncOpResult } from './sync-op';

/** A claimed op older than this was cut short (the API restarted): it runs again. */
const STALE_CLAIM_MS = 2 * 60_000;

/**
 * Claims a change's opId (a unique row) before it runs. null: this push
 * runs it. Otherwise the answer to give instead: the first run's answer,
 * or RETRY while that run is still going. A claim left by a run cut
 * short is taken over.
 */
export async function claimOp(
  prisma: PrismaService,
  userId: string,
  deviceId: string,
  op: SyncOp,
): Promise<SyncOpResult | null> {
  const claim = {
    userId,
    opId: op.opId,
    deviceId,
    kind: op.kind,
    entity: op.entity,
    entityId: op.entityId ?? null,
    clientWrittenAt: op.clientWrittenAt,
  };
  try {
    await prisma.syncOperation.create({
      data: { ...claim, status: 'PENDING', result: {} as never },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const done = await prisma.syncOperation.findUnique({
      where: { userId_opId: { userId, opId: op.opId } },
    });
    if (done && done.status !== 'PENDING') {
      return done.result as unknown as SyncOpResult;
    }
    const age = done ? Date.now() - done.receivedAt.getTime() : 0;
    if (age < STALE_CLAIM_MS) {
      return {
        opId: op.opId,
        status: 'RETRY',
        message: 'Already being applied',
      };
    }
    // Cut short (the API restarted mid-change): it runs again.
    await prisma.syncOperation.update({
      where: { userId_opId: { userId, opId: op.opId } },
      data: { receivedAt: new Date() },
    });
  }
  return null;
}

/** Drops a claim (a transient failure: the device sends the change again). */
export function dropOp(
  prisma: PrismaService,
  userId: string,
  opId: string,
): Promise<unknown> {
  return prisma.syncOperation
    .delete({ where: { userId_opId: { userId, opId } } })
    .catch(() => undefined);
}

/** Keeps a change's answer for its resends. */
export function recordOp(
  prisma: PrismaService,
  userId: string,
  opId: string,
  result: SyncOpResult,
): Promise<unknown> {
  return prisma.syncOperation.update({
    where: { userId_opId: { userId, opId } },
    data: { status: result.status, result: result as never },
  });
}

/**
 * Whether the row is at the version this device's last applied change to
 * it left: nobody else wrote it since, so a later edit made on the same
 * base is this device's next step, not a conflict.
 */
export async function onlyMine(
  prisma: PrismaService,
  userId: string,
  deviceId: string,
  op: SyncOp,
  serverVersion: number,
): Promise<boolean> {
  if (!op.entityId) return false;
  const last = await prisma.syncOperation.findFirst({
    where: {
      userId,
      entity: op.entity,
      entityId: op.entityId,
      status: 'APPLIED',
    },
    orderBy: { receivedAt: 'desc' },
    select: { deviceId: true, result: true },
  });
  const result = last?.result as SyncOpResult | null | undefined;
  return (
    last?.deviceId === deviceId &&
    result?.version === serverVersion &&
    (result.baseVersion ?? null) === (op.baseVersion ?? null)
  );
}
