import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '@finnit/database';

/** A database transaction opened by `PrismaService.inTransaction`, while it is open. */
interface Scope {
  tx: Prisma.TransactionClient;
  open: boolean;
}

const scopes = new AsyncLocalStorage<Scope>();

/**
 * The app's PrismaClient. Inside `inTransaction(work)` every query made
 * through it (also from other services, and their own `$transaction`
 * calls) runs in that one database transaction, so a version check and the
 * service's writes commit or roll back together. Work started there that
 * outlives the transaction (background jobs) falls back to the client.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env['DATABASE_URL'],
      // A session left open inside a transaction holds back every
      // device's pull window (syncChanges waits for the oldest running
      // transaction): Postgres ends it after a minute.
      options: '-c idle_in_transaction_session_timeout=60000',
    });
    super({ adapter });
    // Every instance routes through the open transaction (tests included).
    return new Proxy(this, {
      get(target, prop, receiver) {
        const scope = scopes.getStore();
        if (scope?.open && typeof prop === 'string') {
          if (prop === '$transaction') {
            return (arg: unknown) =>
              typeof arg === 'function'
                ? (arg as (tx: Prisma.TransactionClient) => unknown)(scope.tx)
                : Promise.all(arg as Promise<unknown>[]);
          }
          if (prop !== 'inTransaction' && prop in scope.tx) {
            const value = (scope.tx as unknown as Record<string, unknown>)[
              prop
            ];
            return typeof value === 'function'
              ? ((value as (...a: unknown[]) => unknown).bind(
                  scope.tx,
                ) as unknown)
              : value;
          }
        }
        const value = Reflect.get(target, prop, receiver) as unknown;
        return typeof value === 'function'
          ? ((value as (...a: unknown[]) => unknown).bind(target) as unknown)
          : value;
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  /**
   * Runs `work` in one database transaction that every PrismaService query
   * inside it joins. Nested calls join the outer transaction.
   */
  inTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options: { timeout?: number } = {},
  ): Promise<T> {
    const current = scopes.getStore();
    if (current?.open) return work(current.tx);
    return super.$transaction(
      async (tx) => {
        const scope: Scope = { tx, open: true };
        try {
          return await scopes.run(scope, () => work(tx));
        } finally {
          scope.open = false;
        }
      },
      { timeout: options.timeout ?? 30_000, maxWait: 10_000 },
    );
  }
}
