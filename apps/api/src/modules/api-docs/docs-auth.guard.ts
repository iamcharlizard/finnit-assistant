import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { clientIp } from '../../common/throttling/client-ip';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import { PrismaService } from '../../services/prisma.service';
import { DocsLoginThrottle } from './docs-login-throttle';
import {
  docsForbidden,
  docsTooManyAttempts,
  docsUnauthorized,
} from './docs-errors';

export interface DocsUser {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
}

export type DocsRequest = Request & { docsUser?: DocsUser };

/** Checked when the email is unknown, so both cases take about as long. */
const DUMMY_HASH = hashPassword('finnit-docs-dummy-password');

/** `/docs/internal` and everything under it: admins only. */
export function isInternalDocsPath(path: string): boolean {
  return path === '/docs/internal' || path.startsWith('/docs/internal/');
}

/** Email and password from an `Authorization: Basic …` header. */
export function basicCredentials(
  header: string | undefined,
): { email: string; password: string } | null {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? '');
  if (!match) return null;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon <= 0) return null;
  return {
    email: decoded.slice(0, colon).trim(),
    password: decoded.slice(colon + 1),
  };
}

/**
 * The API docs (`/docs`) sign in with HTTP Basic: the same email and password
 * as the apps (checked like `AuthService.signIn`). Disabled users, users who
 * asked to delete their account and users without a password (Google/Apple
 * only) are refused. Failed attempts are throttled per IP, and
 * `/docs/internal*` needs an admin. Credentials are never logged.
 */
@Injectable()
export class DocsAuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly throttle: DocsLoginThrottle,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<DocsRequest>();
    http.getResponse<Response>().set({
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    });

    const ip = clientIp(req);
    const wait = this.throttle.retryAfter(ip);
    if (wait > 0) throw docsTooManyAttempts(wait);

    const header = req.headers.authorization;
    // The browser's first request carries no credentials: not a failure.
    if (!header) throw docsUnauthorized();
    const credentials = basicCredentials(header);
    const user = credentials
      ? await this.prisma.user.findFirst({
          where: {
            email: { equals: credentials.email, mode: 'insensitive' },
          },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            passwordHash: true,
            disabledAt: true,
            deletionRequestedAt: true,
          },
        })
      : null;
    const passwordOk = credentials
      ? await verifyPassword(
          credentials.password,
          user ? user.passwordHash : DUMMY_HASH,
        )
      : false;
    if (
      !user ||
      !passwordOk ||
      !user.passwordHash ||
      user.disabledAt ||
      user.deletionRequestedAt
    ) {
      this.throttle.fail(ip);
      throw docsUnauthorized();
    }

    const isAdmin = user.role === 'admin';
    if (isInternalDocsPath(req.path) && !isAdmin) throw docsForbidden();
    req.docsUser = { id: user.id, email: user.email, name: user.name, isAdmin };
    return true;
  }
}
