import { Injectable } from '@nestjs/common';
import type { User as UserRow, UserSession } from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { NotFoundError } from '../../common/exceptions/graphql-error.exception';
import type { SessionClient } from './session-client';

/** How long a session lives without a refresh (same as the refresh token). */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type SessionUser = Pick<UserRow, 'id' | 'tokenVersion' | 'disabledAt'>;

/** A session still lets its tokens in. */
export function isSessionActive(
  session: Pick<
    UserSession,
    'revokedAt' | 'expiresAt' | 'tokenVersion' | 'userId'
  >,
  user: SessionUser,
  now = new Date(),
): boolean {
  return (
    session.userId === user.id &&
    !session.revokedAt &&
    session.expiresAt > now &&
    session.tokenVersion === user.tokenVersion &&
    !user.disabledAt
  );
}

/** Sign-ins: created with the tokens, slid on refresh, ended by the user. */
@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  start(
    user: Pick<UserRow, 'id' | 'tokenVersion'>,
    client: SessionClient,
    now = new Date(),
  ): Promise<UserSession> {
    return this.prisma.userSession.create({
      data: {
        userId: user.id,
        tokenVersion: user.tokenVersion,
        client: client.client,
        deviceName: client.deviceName ?? null,
        userAgent: client.userAgent ?? null,
        ip: client.ip ?? null,
        appVersion: client.appVersion ?? null,
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      },
    });
  }

  /** The session with its user, or null. */
  find(id: string) {
    return this.prisma.userSession.findUnique({
      where: { id },
      include: { user: true },
    });
  }

  /** A refresh: the session is still in use, so it lives 7 more days. */
  async touch(
    id: string,
    client: SessionClient,
    now = new Date(),
  ): Promise<void> {
    await this.prisma.userSession.update({
      where: { id },
      data: {
        lastSeenAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
        ...(client.ip && { ip: client.ip }),
        ...(client.appVersion && { appVersion: client.appVersion }),
        ...(client.deviceName && { deviceName: client.deviceName }),
      },
    });
  }

  /** The user's sessions that are still open, most recent first. */
  async active(user: SessionUser, now = new Date()) {
    const rows = await this.prisma.userSession.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: now },
        tokenVersion: user.tokenVersion,
      },
      include: { pushDevices: { orderBy: { lastSeenAt: 'desc' } } },
      orderBy: { lastSeenAt: 'desc' },
    });
    return user.disabledAt ? [] : rows;
  }

  /**
   * Ends one of the user's sessions: its tokens stop working at once and the
   * phones it registered stop receiving push.
   */
  async revoke(userId: string, id: string, now = new Date()): Promise<boolean> {
    const session = await this.prisma.userSession.findFirst({
      where: { id, userId },
      select: { id: true, revokedAt: true },
    });
    if (!session) throw new NotFoundError('Session not found');
    if (session.revokedAt) return true;
    await this.prisma.$transaction([
      this.prisma.pushDevice.deleteMany({ where: { sessionId: id, userId } }),
      this.prisma.userSession.update({
        where: { id },
        data: { revokedAt: now },
      }),
    ]);
    return true;
  }
}
