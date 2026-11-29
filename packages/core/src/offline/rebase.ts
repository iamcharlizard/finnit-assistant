import type { LocalStore } from './store';
import type { Effect, Entity, OpStatus, OutboxOp, RowData, ServerRow } from './types';

/** Changes whose effects still show locally (not yet in the server's rows). */
export const LIVE_STATUSES: OpStatus[] = ['pending', 'inflight', 'applied', 'conflict', 'rejected', 'blocked'];

/**
 * Children the database deletes with their parent (ON DELETE CASCADE): the
 * server records the parent's deletion only, so the device removes them.
 */
export const CASCADES: Record<Entity, { entity: Entity; field: string }[]> = {
  Account: [{ entity: 'CreditCardTerms', field: 'accountId' }],
  Category: [
    { entity: 'CategoryTranslation', field: 'categoryId' },
    { entity: 'CategoryHidden', field: 'categoryId' },
    { entity: 'BUDGET_CATEGORY', field: 'categoryId' },
    { entity: 'MerchantRule', field: 'categoryId' },
  ],
  Transaction: [
    { entity: 'Attachment', field: 'transactionId' },
    { entity: 'TransactionTag', field: 'transactionId' },
  ],
  RecurringExpense: [{ entity: 'RecurringOccurrence', field: 'recurringExpenseId' }],
  RecurringOccurrence: [{ entity: 'DebtPaymentAllocation', field: 'occurrenceId' }],
  Debt: [
    { entity: 'DebtCharge', field: 'debtId' },
    { entity: 'DebtPayment', field: 'debtId' },
  ],
  DebtPayment: [{ entity: 'DebtPaymentAllocation', field: 'paymentId' }],
  Budget: [{ entity: 'BUDGET_CATEGORY', field: 'budgetId' }],
  Goal: [{ entity: 'GoalContribution', field: 'goalId' }],
  BankConnection: [{ entity: 'LinkedAccount', field: 'bankConnectionId' }],
  Tag: [{ entity: 'TransactionTag', field: 'tagId' }],
};

const cents = (value: number) => Math.round(value * 100) / 100;

/** One effect on a row (null: no row). */
export function applyEffect(row: RowData | null, effect: Effect): RowData | null {
  switch (effect.kind) {
    case 'put':
      return { ...effect.data, id: effect.id };
    case 'delete':
      return null;
    case 'patch': {
      // A change to a row that is gone (deleted on the server) keeps it out.
      if (!row) return null;
      const next: RowData = { ...row, ...(effect.set ?? {}) };
      for (const [field, delta] of Object.entries(effect.inc ?? {})) {
        next[field] = cents(Number(next[field] ?? 0) + delta);
      }
      return next;
    }
  }
}

const keyOf = (entity: Entity, id: string) => `${entity}:${id}`;

/** Every row a set of changes touches. */
export function touchedKeys(ops: Pick<OutboxOp, 'effects'>[]): { entity: Entity; id: string }[] {
  const seen = new Map<string, { entity: Entity; id: string }>();
  for (const op of ops) {
    for (const e of op.effects) seen.set(keyOf(e.entity, e.id), { entity: e.entity, id: e.id });
  }
  return [...seen.values()];
}

/**
 * Recomputes rows for screens: the server's row, then every live change
 * to it in the order they were made.
 */
export async function rebuild(store: LocalStore, keys: { entity: Entity; id: string }[]): Promise<void> {
  if (keys.length === 0) return;
  const live = await store.ops(LIVE_STATUSES);
  for (const { entity, id } of keys) {
    const base = await store.getBase(entity, id);
    let row: RowData | null = base ? { ...base.data, id } : null;
    let dirty = false;
    for (const op of live) {
      for (const effect of op.effects) {
        if (effect.entity === entity && effect.id === id) {
          row = applyEffect(row, effect);
          dirty = true;
        }
      }
    }
    if (row) await store.putLocal(entity, id, row, dirty);
    else await store.removeLocal(entity, id);
  }
}

/** Base rows deleted along with these (cascades), recursively. */
async function cascaded(
  store: LocalStore,
  keys: { entity: Entity; id: string }[],
): Promise<{ entity: Entity; id: string }[]> {
  const out: { entity: Entity; id: string }[] = [];
  const queue = [...keys];
  while (queue.length > 0) {
    const parent = queue.shift()!;
    for (const child of CASCADES[parent.entity] ?? []) {
      for (const row of await store.baseWhere(child.entity, child.field, parent.id)) {
        const k = { entity: row.entity, id: row.id };
        out.push(k);
        queue.push(k);
      }
    }
  }
  return out;
}

/**
 * Saves a pull page in the server layer. Screens are rebuilt by
 * `finishPull` once the whole window is in, so a change pushed just before
 * isn't counted twice in between (its effect replayed on a base that
 * already has it).
 */
export async function mergePullPage(
  store: LocalStore,
  page: { rows: ServerRow[]; tombstones: { entity: Entity; id: string }[] },
): Promise<{ entity: Entity; id: string }[]> {
  const gone = [...page.tombstones, ...(await cascaded(store, page.tombstones))];
  await store.putBase(page.rows);
  await store.deleteBase(gone);
  return [...page.rows.map((r) => ({ entity: r.entity, id: r.id })), ...gone];
}

/**
 * The window is complete: the changes the server applied before the pull
 * began are in its rows now, so they stop replaying, and screens are
 * rebuilt from the new base.
 */
export async function finishPull(
  store: LocalStore,
  touched: { entity: Entity; id: string }[],
  appliedBefore: string,
): Promise<void> {
  const applied = (await store.ops(['applied'])).filter(
    (op) => op.appliedAt !== null && op.appliedAt <= appliedBefore,
  );
  for (const op of applied) await store.removeOp(op.opId);
  const keys = new Map<string, { entity: Entity; id: string }>();
  for (const k of [...touched, ...touchedKeys(applied)]) keys.set(keyOf(k.entity, k.id), k);
  await rebuild(store, [...keys.values()]);
}
