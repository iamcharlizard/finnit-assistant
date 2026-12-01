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
    { entity: 'RecurringMatchSuggestion', field: 'transactionId' },
  ],
  RecurringExpense: [{ entity: 'RecurringOccurrence', field: 'recurringExpenseId' }],
  RecurringOccurrence: [
    { entity: 'DebtPaymentAllocation', field: 'occurrenceId' },
    { entity: 'RecurringMatchSuggestion', field: 'occurrenceId' },
  ],
  Debt: [
    { entity: 'DebtCharge', field: 'debtId' },
    { entity: 'DebtPayment', field: 'debtId' },
  ],
  DebtPayment: [{ entity: 'DebtPaymentAllocation', field: 'paymentId' }],
  DebtCharge: [{ entity: 'DebtChargeInstallment', field: 'chargeId' }],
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
 * already has it). Changes that create a row under a parent deleted on
 * the server are refused: they can't apply there.
 */
export async function mergePullPage(
  store: LocalStore,
  page: { rows: ServerRow[]; tombstones: { entity: Entity; id: string }[] },
): Promise<{ touched: { entity: Entity; id: string }[]; gone: { entity: Entity; id: string }[] }> {
  const gone = [...page.tombstones, ...(await cascaded(store, page.tombstones))];
  await store.putBase(page.rows);
  await store.deleteBase(gone);
  if (gone.length > 0) await refuseOrphans(store, gone);
  return { touched: [...page.rows.map((r) => ({ entity: r.entity, id: r.id })), ...gone], gone };
}

/** Pending changes that put a child of a row now deleted on the server. */
async function refuseOrphans(store: LocalStore, gone: { entity: Entity; id: string }[]): Promise<void> {
  const parents = new Map<string, { entity: Entity; field: string }[]>();
  for (const parent of gone) {
    for (const child of CASCADES[parent.entity] ?? []) {
      const list = parents.get(parent.id) ?? [];
      list.push(child);
      parents.set(parent.id, list);
    }
  }
  if (parents.size === 0) return;
  for (const op of await store.ops(['pending', 'blocked'])) {
    const orphan = op.effects.some(
      (e) =>
        e.kind === 'put' &&
        [...parents.entries()].some(([parentId, children]) =>
          children.some((c) => c.entity === e.entity && e.data[c.field] === parentId),
        ),
    );
    if (orphan) await store.updateOp(op.opId, { status: 'rejected', errorCode: 'PARENT_DELETED', error: null });
  }
}

/**
 * The window is complete: changes the server applied are in its rows now
 * once the copy has the version they left (or their row is gone), so they
 * stop replaying, and screens are rebuilt from the new base. A change
 * without a version (a delete) stops once a pull that began after it ends.
 */
export async function finishPull(
  store: LocalStore,
  touched: { entity: Entity; id: string }[],
  gone: { entity: Entity; id: string }[],
  appliedBefore: string,
  extra: { entity: Entity; id: string }[] = [],
): Promise<void> {
  const goneKeys = new Set(gone.map((k) => keyOf(k.entity, k.id)));
  const done: OutboxOp[] = [];
  for (const op of await store.ops(['applied'])) {
    const rowId = op.appliedRowId ?? op.entityId;
    if (op.appliedVersion !== null && op.appliedVersion !== undefined && rowId) {
      if (goneKeys.has(keyOf(op.entity, rowId))) {
        done.push(op);
        continue;
      }
      const base = await store.getBase(op.entity, rowId);
      if (base && base.version >= op.appliedVersion) done.push(op);
      continue;
    }
    if (op.appliedAt !== null && op.appliedAt <= appliedBefore) done.push(op);
  }
  for (const op of done) await store.removeOp(op.opId);
  const keys = new Map<string, { entity: Entity; id: string }>();
  for (const k of [...touched, ...extra, ...touchedKeys(done)]) keys.set(keyOf(k.entity, k.id), k);
  await rebuild(store, [...keys.values()]);
}
