/**
 * The app's writes for movements, transfers, accounts and categories, done
 * on the device: the rows change at once (as the server would leave them)
 * and the change waits in the outbox for syncPush. Balances move by deltas
 * so they add up with whatever the server did meanwhile.
 */
import { appliedEffect, defaultEffect, effectOf, notCounted, withAmount } from '@finnit/rules/balance-effect';

import { dayKeyOf } from '../../finance/dates';
import { recordChange } from '../engine';
import { autoNameAndCategory } from './catalog';
import type { LocalContext, RootResolver } from '../local-graphql';
import { accountNodes, mapMovement, movementCaches, num } from '../resolvers/finance';
import type { Effect, RowData } from '../types';

type Row = RowData & { id: string };
type Input = Record<string, unknown>;

/** A local write the server would refuse: the same message the API gives. */
export class LocalValidationError extends Error {
  readonly code = 'VALIDATION_ERROR';
}

/** The API stores a movement's day at midnight UTC of the user's local day. */
export function dateOnly(value: unknown): string {
  const raw = String(value);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : dayKeyOf(raw);
  return `${day}T00:00:00.000Z`;
}

const clock = (ctx: LocalContext) => ({ now: () => ctx.now, uuid: ctx.uuid });

/** Pending creates this change needs (an account made offline, say). */
const needs = (...ids: unknown[]) => ids.filter((id): id is string => typeof id === 'string' && id.length > 0);

async function requireRow(ctx: LocalContext, entity: string, id: string): Promise<Row> {
  const row = (await ctx.store.get(entity, id)) as Row | null;
  if (!row) throw new LocalValidationError(`${entity} not found`);
  return row;
}

/** The fields an imported movement keeps from the bank (the API's rule). */
const EDITABLE_ON_IMPORTED = new Set(['categoryId', 'inProcess', 'notes']);

async function showMovement(ctx: LocalContext, id: string) {
  const row = (await ctx.store.get('Transaction', id)) as Row;
  return mapMovement(row, await movementCaches(ctx));
}

export const financeCommands: Record<string, RootResolver> = {
  async createTransaction(args, ctx) {
    const input = args.input as Input;
    const account = await requireRow(ctx, 'Account', String(input.accountId));
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    const amount = num(input.amount);
    const type = String(input.type) as 'income' | 'expense';
    const effect = defaultEffect(type, amount);
    const isPending = Boolean(input.isPending);
    const row: Row = {
      id,
      userId: ctx.userId,
      accountId: account.id,
      categoryId: (input.categoryId as string | undefined) ?? null,
      categorySource: input.categoryId ? 'manual' : null,
      type,
      amount,
      balanceEffect: effect,
      currency: String(input.currency ?? account.currency),
      txnDate: dateOnly(input.txnDate),
      description: (input.description as string | undefined) ?? null,
      merchantName: (input.merchantName as string | undefined) ?? null,
      notes: null,
      isPending,
      inProcess: false,
      cancelledAt: null,
      isRecurringInstance: false,
      source: 'manual',
      aliasId: null,
      aliasName: null,
      isPrivate: false,
      suggestedCategoryId: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    // Its automatic name, and without a category the merchant rule's (as the API does on create).
    Object.assign(row, await autoNameAndCategory(ctx, row));
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transaction',
      kind: 'create',
      entityId: id,
      args: { input },
      effects: [
        { kind: 'put', entity: 'Transaction', id, data: row },
        { kind: 'patch', entity: 'Account', id: account.id, inc: { balanceCurrent: appliedEffect(effect, isPending) } },
      ],
      label: `${type === 'income' ? 'Ingreso' : 'Gasto'} · ${row.merchantName ?? row.description ?? amount}`,
      dependsOn: needs(account.id, input.categoryId),
    });
    return showMovement(ctx, id);
  },

  async updateTransaction(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const current = await requireRow(ctx, 'Transaction', id);
    const caches = await movementCaches(ctx);
    if (current.source !== 'manual') {
      const changed = Object.keys(input).filter((k) => !EDITABLE_ON_IMPORTED.has(k) && input[k] !== undefined);
      if (changed.length > 0) {
        throw new LocalValidationError('Cannot modify imported transactions; only the category and notes can change');
      }
    }
    if (caches.transfers.has(id) && input.amount !== undefined && num(input.amount) !== num(current.amount)) {
      throw new LocalValidationError('Cannot change the amount of a transfer; delete it and create it again');
    }
    const effect = effectOf({ type: current.type as 'income', amount: num(current.amount), balanceEffect: current.balanceEffect as number | null });
    const newEffect = input.amount !== undefined ? withAmount(effect, num(input.amount)) : effect;
    const delta =
      appliedEffect(newEffect, notCounted({ isPending: (input.isPending as boolean | undefined) ?? Boolean(current.isPending), cancelledAt: current.cancelledAt as string | null })) -
      appliedEffect(effect, notCounted({ isPending: Boolean(current.isPending), cancelledAt: current.cancelledAt as string | null }));
    const set: RowData = { ...input, balanceEffect: newEffect, updatedAt: ctx.now.toISOString() };
    if (input.notes !== undefined) set.notes = String(input.notes ?? '').trim() || null;
    if (input.txnDate) set.txnDate = dateOnly(input.txnDate);
    if (input.categoryId) Object.assign(set, { categorySource: 'manual', suggestedCategoryId: null, suggestedBy: null });
    const effects: Effect[] = [{ kind: 'patch', entity: 'Transaction', id, set }];
    if (delta !== 0) effects.push({ kind: 'patch', entity: 'Account', id: String(current.accountId), inc: { balanceCurrent: delta } });
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transaction',
      kind: 'update',
      entityId: id,
      args: { input },
      base: await ctx.store.getBase('Transaction', id),
      effects,
      label: `Editado · ${mapMovement(current, caches).displayName}`,
      dependsOn: needs(id, input.categoryId),
    });
    return showMovement(ctx, id);
  },

  async setTransactionAlias(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const current = await requireRow(ctx, 'Transaction', id);
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    if (input.displayName !== undefined) set.aliasName = String(input.displayName ?? '').trim() || null;
    if (input.isPrivate !== undefined && input.isPrivate !== null) set.isPrivate = Boolean(input.isPrivate);
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transaction',
      kind: 'setAlias',
      entityId: id,
      args: { input },
      base: await ctx.store.getBase('Transaction', id),
      effects: [{ kind: 'patch', entity: 'Transaction', id, set }],
      label: `Nombre · ${String(set.aliasName ?? current.aliasName ?? current.merchantName ?? current.description ?? '')}`,
      dependsOn: needs(id),
    });
    return showMovement(ctx, id);
  },

  async deleteTransaction(args, ctx) {
    const id = String(args.id);
    const current = await requireRow(ctx, 'Transaction', id);
    const caches = await movementCaches(ctx);
    if (current.type === 'adjustment') {
      throw new LocalValidationError('Balance adjustments cannot be deleted; update the balance instead');
    }
    const transfer = caches.transfers.get(id);
    if (transfer) return financeCommands.deleteTransfer!({ transferId: transfer.transferId }, ctx);
    const effect = effectOf({ type: current.type as 'income', amount: num(current.amount), balanceEffect: current.balanceEffect as number | null });
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transaction',
      kind: 'delete',
      entityId: id,
      args: null,
      base: await ctx.store.getBase('Transaction', id),
      effects: [
        { kind: 'delete', entity: 'Transaction', id },
        {
          kind: 'patch',
          entity: 'Account',
          id: String(current.accountId),
          inc: { balanceCurrent: -appliedEffect(effect, notCounted({ isPending: Boolean(current.isPending), cancelledAt: current.cancelledAt as string | null })) },
        },
      ],
      label: `Eliminado · ${mapMovement(current, caches).displayName}`,
      dependsOn: needs(id),
    });
    return true;
  },

  async createTransfer(args, ctx) {
    const input = args.input as Input;
    if (input.fromTransactionId || input.toTransactionId) {
      // Turning recorded movements into a transfer needs the server's rules.
      throw new Error('OFFLINE_UNSUPPORTED');
    }
    if (input.fromAccountId === input.toAccountId) throw new LocalValidationError('Cannot transfer to the same account');
    const accounts = await accountNodes(ctx);
    const from = accounts.get(String(input.fromAccountId));
    const to = accounts.get(String(input.toAccountId));
    if (!from || !to) throw new LocalValidationError('Account not found');
    if (from.currency !== to.currency) throw new LocalValidationError('Currency conversion not supported yet');
    const amount = num(input.amount);
    if (num(from.balanceCurrent) < amount) {
      const error = new LocalValidationError('Insufficient balance in source account');
      Object.assign(error, { code: 'INSUFFICIENT_BALANCE' });
      throw error;
    }
    const transferId = ctx.uuid();
    const fromTxnId = ctx.uuid();
    const toTxnId = ctx.uuid();
    const now = ctx.now.toISOString();
    const txnDate = dateOnly(input.txnDate ?? ctx.today);
    const description = (input.description as string | undefined) || `Transfer to ${String(to.name)}`;
    const side = (id: string, accountId: string, currency: unknown, effect: number): Row => ({
      id,
      userId: ctx.userId,
      accountId,
      categoryId: null,
      type: 'transfer',
      amount,
      balanceEffect: effect,
      currency,
      txnDate,
      description,
      merchantName: null,
      notes: null,
      isPending: false,
      inProcess: false,
      cancelledAt: null,
      isRecurringInstance: false,
      source: 'manual',
      aliasId: null,
      aliasName: null,
      isPrivate: false,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transfer',
      kind: 'create',
      entityId: transferId,
      args: { input, fromTxnId, toTxnId },
      effects: [
        { kind: 'put', entity: 'Transaction', id: fromTxnId, data: side(fromTxnId, String(from.id), from.currency, -amount) },
        { kind: 'put', entity: 'Transaction', id: toTxnId, data: side(toTxnId, String(to.id), to.currency, amount) },
        { kind: 'put', entity: 'Transfer', id: transferId, data: { id: transferId, fromTxnId, toTxnId, amount, convertedAt: null, createdAt: now, version: 1 } },
        { kind: 'patch', entity: 'Account', id: String(from.id), inc: { balanceCurrent: -amount } },
        { kind: 'patch', entity: 'Account', id: String(to.id), inc: { balanceCurrent: amount } },
      ],
      label: `Transferencia · ${String(from.name)} → ${String(to.name)}`,
      dependsOn: needs(from.id, to.id),
    });
    return {
      id: transferId,
      amount,
      fromTxnId,
      toTxnId,
      createdAt: now,
      fromTxn: await showMovement(ctx, fromTxnId),
      toTxn: await showMovement(ctx, toTxnId),
    };
  },

  async deleteTransfer(args, ctx) {
    const transferId = String(args.transferId);
    const transfer = await requireRow(ctx, 'Transfer', transferId);
    if (transfer.convertedAt) {
      // Its sides go back to being expenses/income: the server's rules.
      throw new Error('OFFLINE_UNSUPPORTED');
    }
    const sides = await Promise.all([
      requireRow(ctx, 'Transaction', String(transfer.fromTxnId)),
      requireRow(ctx, 'Transaction', String(transfer.toTxnId)),
    ]);
    const effects: Effect[] = [{ kind: 'delete', entity: 'Transfer', id: transferId }];
    for (const side of sides) {
      const effect = effectOf({ type: side.type as 'transfer', amount: num(side.amount), balanceEffect: side.balanceEffect as number | null });
      effects.push({ kind: 'delete', entity: 'Transaction', id: side.id });
      effects.push({
        kind: 'patch',
        entity: 'Account',
        id: String(side.accountId),
        inc: { balanceCurrent: -appliedEffect(effect, notCounted({ isPending: Boolean(side.isPending), cancelledAt: side.cancelledAt as string | null })) },
      });
    }
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Transfer',
      kind: 'delete',
      entityId: transferId,
      args: null,
      base: await ctx.store.getBase('Transfer', transferId),
      effects,
      label: 'Transferencia eliminada',
      dependsOn: needs(transferId),
    });
    return true;
  },

  async createAccount(args, ctx) {
    const input = args.input as Input;
    const id = ctx.uuid();
    const openingTxnId = ctx.uuid();
    const now = ctx.now.toISOString();
    const initial = num(input.initialBalance);
    const effects: Effect[] = [
      {
        kind: 'put',
        entity: 'Account',
        id,
        data: {
          id,
          userId: ctx.userId,
          type: input.type,
          name: input.name,
          currency: input.currency,
          balanceCurrent: initial,
          metadata: (input.metadata as RowData | undefined) ?? null,
          archived: false,
          isDefaultCash: false,
          includeInTotal: true,
          createdAt: now,
          updatedAt: now,
          version: 1,
        },
      },
    ];
    if (initial !== 0) {
      effects.push({
        kind: 'put',
        entity: 'Transaction',
        id: openingTxnId,
        data: {
          id: openingTxnId,
          userId: ctx.userId,
          accountId: id,
          categoryId: null,
          type: 'adjustment',
          amount: Math.abs(initial),
          balanceEffect: initial,
          currency: input.currency,
          txnDate: dateOnly(ctx.today),
          description: 'Initial balance',
          isPending: false,
          inProcess: false,
          cancelledAt: null,
          source: 'manual',
          isPrivate: false,
          createdAt: now,
          updatedAt: now,
          version: 1,
        },
      });
    }
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Account',
      kind: 'create',
      entityId: id,
      args: { input, openingTxnId },
      effects,
      label: `Cuenta nueva · ${String(input.name)}`,
    });
    return (await accountNodes(ctx)).get(id);
  },

  async updateAccount(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const current = await requireRow(ctx, 'Account', id);
    if (current.isDefaultCash && input.archived) throw new LocalValidationError('The cash account cannot be archived');
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    for (const field of ['name', 'archived', 'includeInTotal'] as const) if (input[field] !== undefined) set[field] = input[field];
    if (input.metadata) set.metadata = { ...((current.metadata as RowData | null) ?? {}), ...(input.metadata as RowData) };
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Account',
      kind: 'update',
      entityId: id,
      args: { input },
      base: await ctx.store.getBase('Account', id),
      effects: [{ kind: 'patch', entity: 'Account', id, set }],
      label: `Cuenta · ${String(input.name ?? current.name)}`,
      dependsOn: needs(id),
    });
    return (await accountNodes(ctx)).get(id);
  },

  async deleteAccount(args, ctx) {
    const id = String(args.id);
    const current = await requireRow(ctx, 'Account', id);
    if (current.isDefaultCash) throw new LocalValidationError('The cash account cannot be deleted');
    const movements = await ctx.store.list('Transaction', { where: { accountId: id } });
    if (movements.length > 0) throw new LocalValidationError('Cannot delete account with existing transactions');
    await recordChange(ctx.store, clock(ctx), {
      entity: 'Account',
      kind: 'delete',
      entityId: id,
      args: null,
      base: await ctx.store.getBase('Account', id),
      effects: [{ kind: 'delete', entity: 'Account', id }],
      label: `Cuenta eliminada · ${String(current.name)}`,
      dependsOn: needs(id),
    });
    return true;
  },
};
