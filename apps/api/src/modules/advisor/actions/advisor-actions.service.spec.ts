import { StaleVersionError } from '../../../common/exceptions/graphql-error.exception';
import { FactRegistry, RefRegistry, ToolInputError } from '../facts';
import type { ToolContext } from '../tools/tool.types';
import {
  ACTION_TTL_MS,
  AdvisorActionsService,
} from './advisor-actions.service';

const now = new Date('2026-12-07T18:00:00Z');

function setup() {
  const prisma = {
    recurringExpense: { findFirst: jest.fn() },
    goal: { findFirst: jest.fn() },
    category: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    budget: { findFirst: jest.fn() },
    advisorAction: {
      create: jest.fn().mockResolvedValue({ id: 'act-1' }),
      update: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    advisorMessage: { findUnique: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
    // versionedCall: run the work after the (mocked) check.
    inTransaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((work: (tx: unknown) => unknown) =>
    work(prisma),
  );
  const recurring = { update: jest.fn().mockResolvedValue({}) };
  const essentials = {
    profile: jest.fn().mockResolvedValue(null),
    saveProfile: jest.fn(),
  };
  const budgets = { create: jest.fn(), update: jest.fn(), findById: jest.fn() };
  const goals = { addContribution: jest.fn() };
  const plans = {
    savingsTarget: jest.fn().mockResolvedValue(null),
    setSavingsTarget: jest.fn(),
  };
  const service = new AdvisorActionsService(
    prisma as never,
    recurring as never,
    essentials as never,
    budgets as never,
    goals as never,
    plans as never,
  );
  const ctx = {
    userId: 'u1',
    locale: 'es',
    today: '2026-12-07',
    conversationId: 'c1',
    messageId: 'm1',
    facts: new FactRegistry(),
    refs: new RefRegistry({ r1: 'rec-1', g1: 'goal-1' }),
    answers: new Map(),
  } as unknown as ToolContext;
  return { prisma, recurring, goals, plans, service, ctx };
}

const recurringRow = {
  id: 'rec-1',
  name: 'Netflix',
  active: true,
  version: 4,
  amount: 299,
  frequency: 'monthly',
  interval: 1,
  currency: 'MXN',
  debtId: null,
  startDate: new Date('2025-01-01'),
  nextDueDate: null,
};

const proposed = (over: Record<string, unknown> = {}) => ({
  id: 'act-1',
  userId: 'u1',
  messageId: 'm1',
  status: 'proposed',
  payload: { type: 'pause_recurring', recurringId: 'rec-1' },
  preview: {
    id: 'b1',
    kind: 'action',
    actionId: 'act-1',
    type: 'pause_recurring',
    status: 'proposed',
  },
  targetVersion: 4,
  result: null,
  expiresAt: new Date(now.getTime() + 1000),
  ...over,
});

describe('AdvisorActionsService', () => {
  it('proposes a pause with a server-built card and the row version', async () => {
    const { service, ctx, prisma } = setup();
    prisma.recurringExpense.findFirst.mockResolvedValue(recurringRow);
    const block = await service.propose(
      ctx,
      { type: 'pause_recurring', recurringRef: 'r1' },
      'MXN',
      now,
    );
    expect(prisma.recurringExpense.findFirst.mock.calls[0][0].where).toEqual({
      id: 'rec-1',
      userId: 'u1',
    });
    expect(prisma.advisorAction.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u1',
      type: 'pause_recurring',
      targetId: 'rec-1',
      targetVersion: 4,
      expiresAt: new Date(now.getTime() + ACTION_TTL_MS),
    });
    expect(block).toMatchObject({
      kind: 'action',
      actionId: 'act-1',
      status: 'proposed',
      summary: {
        key: 'advisor.actions.summaries.pause_recurring',
        values: { name: 'Netflix' },
      },
    });
    expect(
      block.details.find(
        (d) =>
          'key' in d.label &&
          d.label.key === 'advisor.actions.details.monthlySaving',
      )?.value,
    ).toEqual({
      kind: 'money',
      amount: 299,
      currency: 'MXN',
    });
  });

  it("refuses other users' rows, unknown refs and invalid input", async () => {
    const { service, ctx, prisma } = setup();
    prisma.recurringExpense.findFirst.mockResolvedValue(null);
    await expect(
      service.propose(
        ctx,
        { type: 'pause_recurring', recurringRef: 'r1' },
        'MXN',
      ),
    ).rejects.toThrow(ToolInputError);
    await expect(
      service.propose(
        ctx,
        { type: 'pause_recurring', recurringRef: 'r9' },
        'MXN',
      ),
    ).rejects.toThrow(ToolInputError);
    await expect(
      service.propose(ctx, { type: 'delete_everything' }, 'MXN'),
    ).rejects.toThrow(ToolInputError);
    prisma.recurringExpense.findFirst.mockResolvedValue(recurringRow);
    await expect(
      service.propose(
        ctx,
        { type: 'end_recurring', recurringRef: 'r1', endDate: '2020-01-01' },
        'MXN',
      ),
    ).rejects.toThrow('today or later');
    await expect(
      service.propose(
        ctx,
        { type: 'add_goal_contribution', goalRef: 'g1', amount: -3 },
        'MXN',
      ),
    ).rejects.toThrow(ToolInputError);
    await expect(
      service.propose(ctx, { type: 'save_essentials_answers' }, 'MXN'),
    ).rejects.toThrow('essentials.household');
    expect(prisma.advisorAction.create).not.toHaveBeenCalled();
  });

  it('confirms once: the claim is atomic and a second confirm runs nothing', async () => {
    const { service, prisma, recurring } = setup();
    prisma.advisorAction.updateMany.mockResolvedValueOnce({ count: 1 });
    prisma.advisorAction.findFirst.mockResolvedValue(proposed());
    prisma.advisorMessage.findUnique.mockResolvedValue({
      blocks: [
        { id: 'b1', kind: 'action', actionId: 'act-1', status: 'proposed' },
        { id: 'b2', kind: 'kpis', items: [] },
      ],
    });
    // versionedCall checks the version inside inTransaction, then runs the work.
    prisma.inTransaction.mockImplementation((work: (tx: unknown) => unknown) =>
      work({
        $queryRawUnsafe: jest
          .fn()
          .mockResolvedValue([{ version: 4, owner: 'u1' }]),
      }),
    );

    const first = await service.confirm('u1', 'act-1', now);
    expect(first.status).toBe('confirmed');
    expect(recurring.update).toHaveBeenCalledWith('rec-1', 'u1', {
      active: false,
    });
    expect(prisma.advisorAction.updateMany.mock.calls[0][0].where).toEqual({
      id: 'act-1',
      userId: 'u1',
      status: 'proposed',
      expiresAt: { gt: now },
    });
    const savedBlocks =
      prisma.advisorMessage.update.mock.calls[0][0].data.blocks;
    expect(savedBlocks[0]).toMatchObject({
      actionId: 'act-1',
      status: 'confirmed',
    });
    expect(savedBlocks[1]).toEqual({ id: 'b2', kind: 'kpis', items: [] });

    prisma.advisorAction.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.advisorAction.findFirst.mockResolvedValue(
      proposed({ status: 'confirmed', preview: first.block }),
    );
    const second = await service.confirm('u1', 'act-1', now);
    expect(second.status).toBe('confirmed');
    expect(recurring.update).toHaveBeenCalledTimes(1);
  });

  it('expires a proposal past its time', async () => {
    const { service, prisma, recurring } = setup();
    prisma.advisorAction.updateMany.mockResolvedValue({ count: 0 });
    prisma.advisorAction.findFirst.mockResolvedValue(
      proposed({ expiresAt: new Date(now.getTime() - 1) }),
    );
    prisma.advisorMessage.findUnique.mockResolvedValue({ blocks: [] });
    const out = await service.confirm('u1', 'act-1', now);
    expect(out.status).toBe('expired');
    expect(out.block.status).toBe('expired');
    expect(recurring.update).not.toHaveBeenCalled();
  });

  it('fails as stale when the row changed since the proposal', async () => {
    const { service, prisma, recurring } = setup();
    prisma.advisorAction.updateMany.mockResolvedValue({ count: 1 });
    prisma.advisorAction.findFirst.mockResolvedValue(proposed());
    prisma.advisorMessage.findUnique.mockResolvedValue({ blocks: [] });
    prisma.inTransaction.mockImplementation(() =>
      Promise.reject(new StaleVersionError('RecurringExpense', 'rec-1', 5)),
    );
    const out = await service.confirm('u1', 'act-1', now);
    expect(out).toMatchObject({
      status: 'failed',
      block: { status: 'failed', failure: 'stale' },
    });
    expect(recurring.update).not.toHaveBeenCalled();
  });

  it("answers not found for someone else's action", async () => {
    const { service, prisma } = setup();
    prisma.advisorAction.updateMany.mockResolvedValue({ count: 0 });
    prisma.advisorAction.findFirst.mockResolvedValue(null);
    await expect(service.confirm('u2', 'act-1', now)).rejects.toThrow(
      'Action not found',
    );
    await expect(service.reject('u2', 'act-1', now)).rejects.toThrow(
      'Action not found',
    );
  });

  it('rejects a proposal without running it', async () => {
    const { service, prisma, recurring } = setup();
    prisma.advisorAction.updateMany.mockResolvedValue({ count: 1 });
    prisma.advisorAction.findFirst.mockResolvedValue(proposed());
    prisma.advisorMessage.findUnique.mockResolvedValue({ blocks: [] });
    const out = await service.reject('u1', 'act-1', now);
    expect(out).toMatchObject({
      status: 'rejected',
      block: { status: 'rejected' },
    });
    expect(recurring.update).not.toHaveBeenCalled();
  });

  it('proposes a savings target and saves it on confirm', async () => {
    const { service, ctx, prisma, plans } = setup();
    plans.savingsTarget.mockResolvedValue(10);
    const block = await service.propose(
      ctx,
      { type: 'set_savings_target', targetPct: 20 },
      'MXN',
      now,
    );
    expect(prisma.advisorAction.create.mock.calls[0][0].data).toMatchObject({
      type: 'set_savings_target',
      payload: { type: 'set_savings_target', targetPct: 20 },
      targetId: null,
      targetVersion: null,
    });
    expect(block.summary).toEqual({
      key: 'advisor.actions.summaries.set_savings_target',
      values: { pct: 20 },
    });
    expect(block.details.map((d) => d.value)).toEqual([
      { kind: 'percent', value: 10 },
      { kind: 'percent', value: 20 },
    ]);

    prisma.advisorAction.updateMany.mockResolvedValue({ count: 1 });
    prisma.advisorAction.findFirst.mockResolvedValue(
      proposed({
        payload: { type: 'set_savings_target', targetPct: 20 },
        targetVersion: null,
      }),
    );
    prisma.advisorMessage.findUnique.mockResolvedValue({ blocks: [] });
    const out = await service.confirm('u1', 'act-1', now);
    expect(out.status).toBe('confirmed');
    expect(plans.setSavingsTarget).toHaveBeenCalledWith('u1', 20);
  });

  it('clears the savings target and refuses invalid or unchanged ones', async () => {
    const { service, ctx, plans } = setup();
    for (const targetPct of [0, 81, 12.5, 'mucho']) {
      await expect(
        service.propose(ctx, { type: 'set_savings_target', targetPct }, 'MXN'),
      ).rejects.toBeInstanceOf(ToolInputError);
    }
    await expect(
      service.propose(ctx, { type: 'set_savings_target' }, 'MXN'),
    ).rejects.toBeInstanceOf(ToolInputError);
    // Nothing saved: nothing to clear.
    await expect(
      service.propose(
        ctx,
        { type: 'set_savings_target', clearTarget: true },
        'MXN',
      ),
    ).rejects.toThrow('There is no savings target to clear');

    plans.savingsTarget.mockResolvedValue(15);
    const block = await service.propose(
      ctx,
      { type: 'set_savings_target', clearTarget: true },
      'MXN',
      now,
    );
    expect(block.summary).toEqual({
      key: 'advisor.actions.summaries.clear_savings_target',
    });
  });
});
