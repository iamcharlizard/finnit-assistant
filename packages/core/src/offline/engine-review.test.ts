import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  DATA_FORMAT,
  MAX_RETRIES,
  canRestore,
  pullChanges,
  pushPending,
  recordChange,
  resolveConflict,
  type EngineClock,
  type PullPage,
  type PushResult,
  type SyncTransport,
} from './engine';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

/** Fixes from the PR review: per-row holds, retries, versions, full downloads, conflicts. */

function clock(): EngineClock & { advance(ms: number): void } {
  let t = Date.parse('2026-11-29T12:00:00Z');
  let n = 0;
  return {
    now: () => new Date(t),
    uuid: () => `id-${++n}`,
    advance: (ms) => {
      t += ms;
    },
  };
}

const row = (entity: string, id: string, data: Record<string, unknown>, version = 1): ServerRow => ({
  entity,
  id,
  version,
  data: { id, ...data },
});

function server(rows: ServerRow[] = []) {
  const table = new Map(rows.map((r) => [`${r.entity}:${r.id}`, r]));
  let answer: (op: { opId: string; entity: string; kind: string; entityId: string | null; args: Record<string, unknown> | null }) => PushResult = (op) => ({
    opId: op.opId,
    status: 'APPLIED',
  });
  const pushed: { entity: string; kind: string; entityId: string | null; args: Record<string, unknown> | null }[] = [];
  let pages: PullPage[] | null = null;
  const transport: SyncTransport = {
    async pull(cursor) {
      if (pages?.length) return pages.shift()!;
      return { rows: [...table.values()], tombstones: [], cursor: `c${cursor ?? ''}x`, hasMore: false, entityIndex: 1, entityCount: 1 };
    },
    async push(_device, ops) {
      return ops.map((op) => {
        pushed.push(op);
        return answer(op);
      });
    },
  };
  return {
    transport,
    pushed,
    put: (r: ServerRow) => table.set(`${r.entity}:${r.id}`, r),
    drop: (entity: string, id: string) => table.delete(`${entity}:${id}`),
    answer: (fn: typeof answer) => {
      answer = fn;
    },
    pages: (list: PullPage[]) => {
      pages = list;
    },
  };
}

const patch = (entity: string, id: string, set: Record<string, unknown>) => ({ kind: 'patch' as const, entity, id, set });

describe('offline engine (review fixes)', () => {
  it('holds only the conflicting row: changes of other rows still go up', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' }), row('Goal', 'g2', { name: 'B' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, base: await store.getBase('Goal', 'g1'), effects: [patch('Goal', 'g1', { name: 'A2' })], label: { key: 'goalEdited' } });
    api.answer((op) => (op.entityId === 'g1' ? { opId: op.opId, status: 'CONFLICT', serverRow: { entity: 'Goal', id: 'g1', version: 2, data: { id: 'g1', name: 'X' } } } : { opId: op.opId, status: 'APPLIED', version: 2 }));
    await pushPending(store, api.transport, c);
    // A second edit of g1 waits behind its conflict; g2's edit goes up.
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, base: await store.getBase('Goal', 'g1'), effects: [patch('Goal', 'g1', { name: 'A3' })], label: { key: 'goalEdited' } });
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g2', args: {}, base: await store.getBase('Goal', 'g2'), effects: [patch('Goal', 'g2', { name: 'B2' })], label: { key: 'goalEdited' } });
    api.pushed.length = 0;
    await pushPending(store, api.transport, c);
    assert.deepEqual(api.pushed.map((p) => p.entityId), ['g2']);
  });

  it(`shows a change that keeps failing as refused after ${MAX_RETRIES} tries, without stopping the others`, async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' }), row('Goal', 'g2', { name: 'B' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, effects: [patch('Goal', 'g1', { name: 'A2' })], label: { key: 'goalEdited' } });
    api.answer((op) => ({ opId: op.opId, status: op.entityId === 'g1' ? 'RETRY' : 'APPLIED' }));
    for (let i = 0; i < MAX_RETRIES; i++) {
      await pushPending(store, api.transport, c);
      c.advance(10 * 60_000);
    }
    const [op] = await store.ops();
    assert.deepEqual([op?.status, op?.errorCode], ['rejected', 'RETRY_LIMIT']);
    // An edit of the same row made after it still goes up (it doesn't wait behind a refusal).
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, effects: [patch('Goal', 'g1', { name: 'A3' })], label: { key: 'goalEdited' } });
    api.answer((o) => ({ opId: o.opId, status: 'APPLIED' }));
    api.pushed.length = 0;
    await pushPending(store, api.transport, c);
    assert.equal(api.pushed.length, 1);
  });

  it('keeps replaying an applied change until the copy has the version it left', async () => {
    const store = new MemoryStore();
    const api = server([row('Account', 'acc', { name: 'Débito', balanceCurrent: 100 })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'create',
      entityId: 't1',
      args: {},
      effects: [
        { kind: 'put', entity: 'Transaction', id: 't1', data: { amount: 30 } },
        { kind: 'patch', entity: 'Account', id: 'acc', inc: { balanceCurrent: -30 } },
      ],
      label: { key: 'newExpense' },
    });
    api.answer((op) => ({ opId: op.opId, status: 'APPLIED', version: 1 }));
    await pushPending(store, api.transport, c);
    c.advance(1000);
    // The server's pull window doesn't have it yet (an older transaction was running).
    await pullChanges(store, api.transport, c);
    assert.equal((await store.get('Account', 'acc'))?.balanceCurrent, 70);
    assert.equal((await store.ops()).length, 1);
    // Now it does: the change stops replaying and the balance stays right.
    api.put(row('Transaction', 't1', { amount: 30 }));
    api.put(row('Account', 'acc', { name: 'Débito', balanceCurrent: 70 }, 2));
    await pullChanges(store, api.transport, c);
    assert.equal((await store.ops()).length, 0);
    assert.equal((await store.get('Account', 'acc'))?.balanceCurrent, 70);
  });

  it('downloads a copy in the old format again, removing what the server no longer has, keeping pending changes', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' }), row('Goal', 'old', { name: 'Gone' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await store.setState({ dataFormat: 1 });
    api.drop('Goal', 'old');
    await recordChange(store, c, { entity: 'Goal', kind: 'create', entityId: 'new', args: {}, effects: [{ kind: 'put', entity: 'Goal', id: 'new', data: { name: 'New' } }], label: { key: 'newGoal' } });
    await pullChanges(store, api.transport, c);
    assert.equal(await store.get('Goal', 'old'), null);
    assert.equal((await store.get('Goal', 'new'))?.name, 'New');
    assert.equal((await store.state()).dataFormat, DATA_FORMAT);
  });

  it('starts over when the server says the cursor is too old', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await store.putBase([row('Goal', 'ghost', { name: 'Deleted long ago' })]);
    await store.putLocal('Goal', 'ghost', { id: 'ghost', name: 'Deleted long ago' }, false);
    api.pages([{ rows: [], tombstones: [], cursor: '', hasMore: false, entityIndex: 0, entityCount: 1, reset: true }]);
    await pullChanges(store, api.transport, c);
    assert.equal(await store.get('Goal', 'ghost'), null);
    assert.equal((await store.get('Goal', 'g1'))?.name, 'A');
  });

  it('goes on with a first download where it was cut', async () => {
    const store = new MemoryStore();
    const api = server();
    const c = clock();
    const cursors: (string | null)[] = [];
    const transport: SyncTransport = {
      ...api.transport,
      async pull(cursor) {
        cursors.push(cursor);
        if (cursor === null) return { rows: [row('Goal', 'g1', { name: 'A' })], tombstones: [], cursor: 'mid', hasMore: true, entityIndex: 0, entityCount: 2 };
        if (cursors.length === 2) throw new Error('cut');
        return { rows: [row('Goal', 'g2', { name: 'B' })], tombstones: [], cursor: 'end', hasMore: false, entityIndex: 2, entityCount: 2 };
      },
    };
    await assert.rejects(pullChanges(store, transport, c));
    await pullChanges(store, transport, c);
    assert.deepEqual(cursors, [null, 'mid', 'mid']);
    assert.equal((await store.get('Goal', 'g1'))?.name, 'A');
    assert.equal((await store.get('Goal', 'g2'))?.name, 'B');
  });

  it('starts a first download cut short over when the server resets it (another database), dropping what it had brought', async () => {
    const store = new MemoryStore();
    const api = server();
    const c = clock();
    let calls = 0;
    const transport: SyncTransport = {
      ...api.transport,
      async pull(cursor) {
        calls += 1;
        if (calls === 1) return { rows: [row('Goal', 'old-db', { name: 'Old' })], tombstones: [], cursor: 'mid', hasMore: true, entityIndex: 0, entityCount: 2 };
        if (calls === 2) throw new Error('cut');
        if (cursor === 'mid') return { rows: [], tombstones: [], cursor: '', hasMore: false, entityIndex: 0, entityCount: 2, reset: true };
        return { rows: [row('Goal', 'new-db', { name: 'New' })], tombstones: [], cursor: 'end', hasMore: false, entityIndex: 2, entityCount: 2 };
      },
    };
    await assert.rejects(pullChanges(store, transport, c));
    await pullChanges(store, transport, c);
    assert.equal(await store.get('Goal', 'old-db'), null);
    assert.equal((await store.get('Goal', 'new-db'))?.name, 'New');
  });

  it('keeps showing an edit of something deleted on the server until the user decides, and restores it with a new id', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A', targetAmount: 10 })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, base: await store.getBase('Goal', 'g1'), effects: [patch('Goal', 'g1', { name: 'A2' })], label: { key: 'goalEdited' } });
    api.answer((op) => ({ opId: op.opId, status: 'CONFLICT', serverRow: null, deleted: true }));
    await pushPending(store, api.transport, c);
    assert.equal((await store.get('Goal', 'g1'))?.name, 'A2');
    const [conflict] = await store.conflicts();
    assert.equal(canRestore(conflict!), true);
    await resolveConflict(store, c, conflict!.opId, 'mine');
    api.answer((op) => ({ opId: op.opId, status: 'APPLIED' }));
    api.pushed.length = 0;
    await pushPending(store, api.transport, c);
    assert.equal(api.pushed[0]?.kind, 'restore');
    assert.equal((api.pushed[0]?.args?.row as { name?: string }).name, 'A2');
    assert.ok(api.pushed[0]?.args?.newId);
  });

  it('refuses a change that adds to something the server deleted', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, {
      entity: 'Goal',
      kind: 'addContribution',
      entityId: 'g1',
      args: {},
      effects: [{ kind: 'put', entity: 'GoalContribution', id: 'gc', data: { goalId: 'g1', amount: 5 } }],
      label: { key: 'newContribution' },
    });
    api.pages([{ rows: [], tombstones: [{ entity: 'Goal', id: 'g1', version: 1 }], cursor: 'c2', hasMore: false, entityIndex: 1, entityCount: 1 }]);
    await pullChanges(store, api.transport, c);
    const [op] = await store.ops();
    assert.deepEqual([op?.status, op?.errorCode], ['rejected', 'PARENT_DELETED']);
  });

  it('compares write times on the server clock', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' })]);
    const c = clock();
    // The phone's clock is 10 minutes behind the server's.
    api.pages([{ rows: [row('Goal', 'g1', { name: 'A' })], tombstones: [], cursor: 'c', hasMore: false, entityIndex: 1, entityCount: 1, serverTime: '2026-11-29T12:10:00.000Z' }]);
    await pullChanges(store, api.transport, c);
    await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, base: await store.getBase('Goal', 'g1'), effects: [patch('Goal', 'g1', { name: 'B' })], label: { key: 'goalEdited' } });
    api.answer((op) => ({ opId: op.opId, status: 'CONFLICT', serverRow: { entity: 'Goal', id: 'g1', version: 2, data: { id: 'g1', name: 'X' } } }));
    await pushPending(store, api.transport, c);
    const [conflict] = await store.conflicts();
    assert.equal(conflict?.mineWrittenAt, '2026-11-29T12:10:00.000Z');
  });

  it("rolls back a failed unit without losing a write made beside it", async () => {
    const store = new MemoryStore();
    const failing = store.transaction(async (tx) => {
      await tx.setState({ lastPullAt: 'during' });
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw new Error('pull failed');
    });
    const beside = store.transaction(async (tx) => tx.setState({ cursor: 'kept' }));
    await assert.rejects(failing);
    await beside;
    const state = await store.state();
    assert.deepEqual([state.cursor, state.lastPullAt], ['kept', null]);
  });

  it('sends again a change left on its way up when the app was closed mid-push', async () => {
    const store = new MemoryStore();
    const api = server([row('Goal', 'g1', { name: 'A' })]);
    const c = clock();
    await pullChanges(store, api.transport, c);
    const op = await recordChange(store, c, { entity: 'Goal', kind: 'update', entityId: 'g1', args: {}, effects: [patch('Goal', 'g1', { name: 'B' })], label: { key: 'goalEdited' } });
    // The push never answered: the app died with it inflight.
    await store.updateOp(op.opId, { status: 'inflight' });
    api.pushed.length = 0;
    await pushPending(store, api.transport, c);
    assert.deepEqual(api.pushed.map((p) => p.entityId), ['g1']);
    assert.equal((await store.ops())[0]?.status, 'applied');
  });
});
