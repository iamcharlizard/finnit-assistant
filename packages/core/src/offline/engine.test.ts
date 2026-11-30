import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  discardChange,
  pullChanges,
  pushPending,
  recordChange,
  resolveConflict,
  syncOnce,
  type EngineClock,
  type PullPage,
  type PushResult,
  type SyncTransport,
} from './engine';
import { MemoryStore } from './store';
import type { ServerRow } from './types';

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

/** A fake API: server rows, and scripted answers to pushes. */
function fakeServer() {
  const rows = new Map<string, ServerRow>();
  const tombstones: { entity: string; id: string; version: number }[] = [];
  let answer: (op: { opId: string; entity: string; kind: string; entityId: string | null }) => PushResult = (op) => ({
    opId: op.opId,
    status: 'APPLIED',
  });
  let online = true;
  const pushed: string[] = [];
  const transport: SyncTransport = {
    async pull(): Promise<PullPage> {
      if (!online) throw new Error('offline');
      const page = { rows: [...rows.values()], tombstones: [...tombstones], cursor: 'c', hasMore: false, entityIndex: 1, entityCount: 1 };
      tombstones.length = 0;
      return page;
    },
    async push(_device, ops) {
      if (!online) throw new Error('offline');
      return ops.map((op) => {
        pushed.push(`${op.entity}.${op.kind}`);
        return answer(op);
      });
    },
  };
  return {
    transport,
    pushed,
    put: (row: ServerRow) => rows.set(`${row.entity}:${row.id}`, row),
    remove: (entity: string, id: string) => {
      rows.delete(`${entity}:${id}`);
      tombstones.push({ entity, id, version: 1 });
    },
    answer: (fn: typeof answer) => {
      answer = fn;
    },
    setOnline: (value: boolean) => {
      online = value;
    },
  };
}

const account = (balance: number, version = 1): ServerRow => ({
  entity: 'Account',
  id: 'acc',
  version,
  data: { id: 'acc', name: 'Débito', balanceCurrent: balance },
});

describe('offline engine', () => {
  it('shows a change at once and counts it once after the sync brings it back', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.put(account(1000));
    await pullChanges(store, server.transport, c);

    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'create',
      entityId: 'tx',
      args: {},
      effects: [
        { kind: 'put', entity: 'Transaction', id: 'tx', data: { amount: 50 } },
        { kind: 'patch', entity: 'Account', id: 'acc', inc: { balanceCurrent: -50 } },
      ],
      label: { key: 'newExpense' },
    });
    assert.equal((await store.get('Account', 'acc'))?.balanceCurrent, 950);

    // The server applies it: its rows now include the movement and the balance.
    c.advance(1000);
    server.answer((op) => {
      server.put({ entity: 'Transaction', id: 'tx', version: 1, data: { id: 'tx', amount: 50 } });
      server.put(account(950, 2));
      return { opId: op.opId, status: 'APPLIED' };
    });
    await syncOnce(store, server.transport, c);
    assert.equal((await store.get('Account', 'acc'))?.balanceCurrent, 950);
    assert.equal((await store.ops()).length, 0);
  });

  it('keeps a balance moved on the server and the offline change together', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.put(account(1000));
    await pullChanges(store, server.transport, c);
    server.setOnline(false);
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'create',
      entityId: 'tx',
      args: {},
      effects: [{ kind: 'patch', entity: 'Account', id: 'acc', inc: { balanceCurrent: -100 } }],
      label: { key: 'newExpense' },
    });
    // Meanwhile the bank sync added income on the server.
    server.put(account(1500, 2));
    server.setOnline(true);
    await pullChanges(store, server.transport, c);
    assert.equal((await store.get('Account', 'acc'))?.balanceCurrent, 1400);
  });

  it('asks on a conflict, and keeps mine on top of the server version when chosen', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.put({ entity: 'Transaction', id: 'tx', version: 1, data: { id: 'tx', notes: 'a' } });
    await pullChanges(store, server.transport, c);
    const base = (await store.getBase('Transaction', 'tx'))!;
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'update',
      entityId: 'tx',
      args: { input: { notes: 'mine' } },
      base,
      effects: [{ kind: 'patch', entity: 'Transaction', id: 'tx', set: { notes: 'mine' } }],
      label: { key: 'movementEdited' },
    });
    server.answer((op) => ({
      opId: op.opId,
      status: 'CONFLICT',
      serverRow: { entity: 'Transaction', id: 'tx', version: 2, data: { id: 'tx', notes: 'web' } },
      deleted: false,
    }));
    await pushPending(store, server.transport, c);
    const [conflict] = await store.conflicts();
    assert.equal(conflict?.server?.notes, 'web');
    assert.equal(conflict?.mine?.notes, 'mine');
    assert.equal((await store.get('Transaction', 'tx'))?.notes, 'mine');

    await resolveConflict(store, c, conflict!.opId, 'mine');
    const [requeued] = await store.ops();
    assert.equal(requeued?.status, 'pending');
    assert.equal(requeued?.baseVersion, 2);
    assert.notEqual(requeued?.opId, conflict!.opId);
    assert.equal((await store.conflicts()).length, 0);
  });

  it('drops my change when the server version is chosen', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.put({ entity: 'Transaction', id: 'tx', version: 1, data: { id: 'tx', notes: 'a' } });
    await pullChanges(store, server.transport, c);
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'update',
      entityId: 'tx',
      args: {},
      base: (await store.getBase('Transaction', 'tx'))!,
      effects: [{ kind: 'patch', entity: 'Transaction', id: 'tx', set: { notes: 'mine' } }],
      label: { key: 'movementEdited' },
    });
    server.answer((op) => ({
      opId: op.opId,
      status: 'CONFLICT',
      serverRow: { entity: 'Transaction', id: 'tx', version: 2, data: { id: 'tx', notes: 'web' } },
    }));
    await pushPending(store, server.transport, c);
    const [conflict] = await store.conflicts();
    await resolveConflict(store, c, conflict!.opId, 'server');
    assert.equal((await store.get('Transaction', 'tx'))?.notes, 'web');
    assert.equal((await store.ops()).length, 0);
  });

  it('blocks a change that needs one the server refused', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    await recordChange(store, c, {
      entity: 'Account',
      kind: 'create',
      entityId: 'new-acc',
      args: {},
      effects: [{ kind: 'put', entity: 'Account', id: 'new-acc', data: { name: 'X' } }],
      label: { key: 'newAccount' },
    });
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'create',
      entityId: 'tx',
      args: {},
      effects: [{ kind: 'put', entity: 'Transaction', id: 'tx', data: { accountId: 'new-acc' } }],
      label: { key: 'newExpense' },
      dependsOn: ['new-acc'],
    });
    server.answer((op) =>
      op.entity === 'Account'
        ? { opId: op.opId, status: 'REJECTED', code: 'CONFLICT', message: 'name taken' }
        : { opId: op.opId, status: 'APPLIED' },
    );
    await pushPending(store, server.transport, c);
    const ops = await store.ops();
    assert.deepEqual(
      ops.map((o) => [o.entity, o.status]),
      [
        ['Account', 'rejected'],
        ['Transaction', 'blocked'],
      ],
    );
    assert.deepEqual(server.pushed, ['Account.create']);

    await discardChange(store, ops[0]!.opId);
    assert.equal(await store.get('Account', 'new-acc'), null);
  });

  it('removes children deleted with their parent on the server', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.put({ entity: 'Transaction', id: 'tx', version: 1, data: { id: 'tx' } });
    server.put({ entity: 'Attachment', id: 'att', version: 1, data: { id: 'att', transactionId: 'tx' } });
    await pullChanges(store, server.transport, c);
    assert.ok(await store.get('Attachment', 'att'));
    server.remove('Transaction', 'tx');
    server.remove('Attachment', 'att'); // the fake keeps no cascades: drop it from its rows
    await pullChanges(store, server.transport, c);
    assert.equal(await store.get('Transaction', 'tx'), null);
    assert.equal(await store.get('Attachment', 'att'), null);
  });

  it('waits before retrying when there is no connection', async () => {
    const store = new MemoryStore();
    const c = clock();
    const server = fakeServer();
    server.setOnline(false);
    await recordChange(store, c, {
      entity: 'Transaction',
      kind: 'create',
      entityId: 'tx',
      args: {},
      effects: [{ kind: 'put', entity: 'Transaction', id: 'tx', data: {} }],
      label: { key: 'newExpense' },
    });
    const result = await syncOnce(store, server.transport, c);
    assert.equal(result.offline, true);
    const [op] = await store.ops();
    assert.equal(op?.status, 'pending');
    assert.equal(op?.attempts, 1);
    server.setOnline(true);
    // Too soon: nothing is sent.
    await pushPending(store, server.transport, c);
    assert.deepEqual(server.pushed, []);
    c.advance(3000);
    await pushPending(store, server.transport, c);
    assert.deepEqual(server.pushed, ['Transaction.create']);
  });
});
