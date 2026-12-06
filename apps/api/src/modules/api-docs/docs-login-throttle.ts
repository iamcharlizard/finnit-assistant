import { Injectable } from '@nestjs/common';

/** Failed docs sign-ins allowed per IP within the window. */
export const DOCS_MAX_FAILURES = 10;
/** How long failed docs sign-ins are remembered, per IP. */
export const DOCS_FAILURE_WINDOW_MS = 15 * 60 * 1000;
/** Past this many tracked IPs, expired entries are swept on the next failure. */
const SWEEP_AT = 10_000;

interface Failures {
  count: number;
  resetAt: number;
}

/**
 * In-memory counter of failed HTTP Basic sign-ins to the API docs, per IP.
 * One API instance runs per environment, so memory is enough; a restart
 * forgets the counts.
 */
@Injectable()
export class DocsLoginThrottle {
  private readonly failures = new Map<string, Failures>();

  /** The clock; tests replace it. */
  now: () => number = Date.now;

  /** Seconds until the IP may try again, or 0 when it is not blocked. */
  retryAfter(ip: string): number {
    const entry = this.current(ip);
    if (!entry || entry.count < DOCS_MAX_FAILURES) return 0;
    return Math.max(1, Math.ceil((entry.resetAt - this.now()) / 1000));
  }

  fail(ip: string): void {
    if (this.failures.size >= SWEEP_AT) this.sweep();
    const entry = this.current(ip);
    if (entry) entry.count += 1;
    else {
      this.failures.set(ip, {
        count: 1,
        resetAt: this.now() + DOCS_FAILURE_WINDOW_MS,
      });
    }
  }

  private current(ip: string): Failures | undefined {
    const entry = this.failures.get(ip);
    if (entry && entry.resetAt <= this.now()) {
      this.failures.delete(ip);
      return undefined;
    }
    return entry;
  }

  private sweep(): void {
    const now = this.now();
    for (const [ip, entry] of this.failures) {
      if (entry.resetAt <= now) this.failures.delete(ip);
    }
  }
}
