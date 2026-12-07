import type { AdvisorEvent } from '@finnit/rules/advisor-events';
import { AdvisorQuotaExceeded } from './advisor-quota.service';
import {
  AdvisorTurnsService,
  parseSendBody,
  titleOf,
  TurnError,
  type PreparedTurn,
} from './advisor-turns.service';

const now = new Date('2026-12-07T18:00:00Z');
const quota = {
  dailyLimit: 30,
  dailyLeft: 29,
  monthlyLimit: 300,
  monthlyLeft: 299,
  dailyResetAt: '2026-12-08T06:00:00.000Z',
  monthlyResetAt: '2027-01-01T06:00:00.000Z',
};

function setup() {
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({ advisorConsentAt: now }),
    },
    advisorConversation: {
      findFirst: jest.fn().mockResolvedValue({ id: 'c1' }),
      create: jest.fn().mockResolvedValue({ id: 'c-new' }),
      update: jest.fn().mockResolvedValue({ id: 'c1' }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ refs: {} }),
    },
    advisorMessage: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      aggregate: jest.fn().mockResolvedValue({ _max: { seq: 4 } }),
      create: jest
        .fn()
        .mockResolvedValueOnce({ id: 'mu' })
        .mockResolvedValueOnce({ id: 'ma' }),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    advisorQuotaEntry: { deleteMany: jest.fn() },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'c1' }]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((work: unknown) =>
    typeof work === 'function'
      ? (work as (tx: unknown) => unknown)(prisma)
      : Promise.all(work as unknown[]),
  );
  const ai = { isAiAvailable: jest.fn().mockResolvedValue(true) };
  const quotaService = {
    reserve: jest.fn().mockResolvedValue(quota),
    ensureRoom: jest.fn().mockResolvedValue(undefined),
    refund: jest.fn().mockResolvedValue(undefined),
    status: jest.fn().mockResolvedValue(quota),
  };
  const loop = { run: jest.fn() };
  const service = new AdvisorTurnsService(
    prisma as never,
    ai as never,
    quotaService as never,
    loop as never,
  );
  const prepare = (conversationId: string, body: unknown) =>
    service.prepare({
      user: { id: 'u1', advisorConsentAt: now },
      conversationId,
      body,
      locale: 'es',
      privacyUnlocked: false,
      now,
    });
  return { prisma, ai, quotaService, loop, service, prepare };
}

async function refused(promise: Promise<unknown>): Promise<TurnError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof TurnError) return error;
    throw error;
  }
  throw new Error('expected a TurnError');
}

describe('AdvisorTurnsService', () => {
  it('parses exactly one of text or a valid answer', () => {
    expect(parseSendBody({ text: '  hola  ' })).toEqual({ text: 'hola' });
    expect(
      parseSendBody({
        answer: { questionId: 'purchase_kind', optionIds: ['msi'] },
      }),
    ).toEqual({
      answer: { questionId: 'purchase_kind', optionIds: ['msi'] },
    });
    for (const body of [
      null,
      {},
      { text: '' },
      { text: 'a', answer: { questionId: 'shared', optionIds: ['yes'] } },
      { answer: { questionId: 'shared', optionIds: ['maybe'] } },
    ]) {
      expect(() => parseSendBody(body)).toThrow(TurnError);
    }
    expect(titleOf('x'.repeat(80))).toHaveLength(60);
  });

  it('requires consent', async () => {
    const { prisma, prepare } = setup();
    prisma.user.findUnique.mockResolvedValue({ advisorConsentAt: null });
    const error = await refused(prepare('new', { text: 'hola' }));
    expect(error.status).toBe(403);
    expect(error.body).toEqual({ error: 'consent_required' });
  });

  it("answers not found for another user's conversation", async () => {
    const { prisma, prepare } = setup();
    prisma.advisorConversation.findFirst.mockResolvedValue(null);
    const error = await refused(prepare('c-other', { text: 'hola' }));
    expect(error.status).toBe(404);
  });

  it('refuses a second turn while one is being written', async () => {
    const { prisma, prepare } = setup();
    prisma.advisorMessage.findFirst.mockResolvedValue({
      id: 'm',
      createdAt: new Date(now.getTime() - 5000),
    });
    expect((await refused(prepare('c1', { text: 'hola' }))).body).toEqual({
      error: 'busy',
    });
  });

  it('refuses while this instance runs a turn of that conversation, and the refusal keeps the running one', async () => {
    const { service, prepare } = setup();
    const first = await prepare('c1', { text: 'uno' });
    expect((await refused(prepare('c1', { text: 'dos' }))).status).toBe(409);
    expect(service.isRunning('c1')).toBe(true);
    await service.cancel('u1', 'c1');
    expect(first.controller.signal.aborted).toBe(true);
  });

  it('two requests at once on one conversation: one runs, the other is busy', async () => {
    const { prisma, prepare } = setup();
    const results = await Promise.allSettled([
      prepare('c1', { text: 'uno' }),
      prepare('c1', { text: 'dos' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const rejected = results.find((r) => r.status === 'rejected') as
      | PromiseRejectedResult
      | undefined;
    expect((rejected?.reason as TurnError).status).toBe(409);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('locks the conversation row in the transaction that saves the messages', async () => {
    const { prisma, prepare } = setup();
    await prepare('c1', { text: 'hola' });
    const [strings, id] = prisma.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      string,
    ];
    expect(strings.join('?')).toContain('FOR UPDATE');
    expect(id).toBe('c1');
  });

  it('frees the conversation when a turn is refused after taking it', async () => {
    const { ai, service, prepare } = setup();
    ai.isAiAvailable.mockResolvedValueOnce(false);
    await refused(prepare('c1', { text: 'hola' }));
    expect(service.isRunning('c1')).toBe(false);
  });

  it('ends a pending answer left by a crash and gives its message back', async () => {
    const { prisma, quotaService, prepare } = setup();
    prisma.advisorMessage.findFirst
      .mockResolvedValueOnce({
        id: 'm-stale',
        seq: 4,
        createdAt: new Date(now.getTime() - 10 * 60 * 1000),
      })
      .mockResolvedValueOnce({ id: 'mu-old', counted: true });
    await prepare('c1', { text: 'hola' });
    expect(prisma.advisorMessage.update).toHaveBeenCalledWith({
      where: { id: 'm-stale' },
      data: { status: 'error' },
    });
    expect(prisma.advisorMessage.findFirst.mock.calls[1][0]).toMatchObject({
      where: { conversationId: 'c1', seq: 3, role: 'user' },
    });
    expect(prisma.advisorMessage.update).toHaveBeenCalledWith({
      where: { id: 'mu-old' },
      data: { counted: false },
    });
    expect(quotaService.refund).toHaveBeenCalledWith(prisma, ['mu-old']);
  });

  it('answers 429 with the period when the quota is used up', async () => {
    const { quotaService, prepare } = setup();
    quotaService.reserve.mockRejectedValue(
      new AdvisorQuotaExceeded('day', quota.dailyResetAt),
    );
    const error = await refused(prepare('c1', { text: 'hola' }));
    expect(error.status).toBe(429);
    expect(error.body).toEqual({
      error: 'quota_exceeded',
      period: 'day',
      resetAt: quota.dailyResetAt,
    });
    // The conversation is free again.
    quotaService.reserve.mockResolvedValue(quota);
  });

  it('answers 503 without an AI model', async () => {
    const { ai, prepare } = setup();
    ai.isAiAvailable.mockResolvedValue(false);
    expect((await refused(prepare('c1', { text: 'hola' }))).body).toEqual({
      error: 'ai_unavailable',
    });
  });

  it('saves a counted user message and a pending answer; a new conversation gets a title', async () => {
    const { prisma, quotaService, prepare } = setup();
    const turn = await prepare('new', { text: '¿Cómo voy este mes?' });
    expect(quotaService.reserve).toHaveBeenCalledWith('u1', prisma, {
      messageId: expect.any(String),
      now,
    });
    const { messageId } = quotaService.reserve.mock.calls[0][2] as {
      messageId: string;
    };
    expect(turn).toMatchObject({
      conversationId: 'c-new',
      title: '¿Cómo voy este mes?',
      counted: true,
      userMessageId: 'mu',
      messageId: 'ma',
    });
    expect(prisma.advisorMessage.create.mock.calls[0][0].data).toMatchObject({
      id: messageId,
      seq: 5,
      role: 'user',
      counted: true,
    });
    expect(prisma.advisorMessage.create.mock.calls[1][0].data).toMatchObject({
      seq: 6,
      role: 'assistant',
      status: 'pending',
    });
  });

  it("doesn't count an answer to a question, and marks the question answered", async () => {
    const { prisma, quotaService, prepare } = setup();
    prisma.advisorMessage.findMany.mockResolvedValueOnce([
      {
        id: 'm4',
        blocks: [
          {
            id: 'b2',
            kind: 'question',
            questionId: 'purchase_kind',
            prompt: { key: 'k' },
            options: [],
            multi: false,
          },
        ],
      },
    ]);
    const turn = await prepare('c1', {
      answer: { questionId: 'purchase_kind', optionIds: ['msi'] },
    });
    expect(turn.counted).toBe(false);
    expect(quotaService.reserve).not.toHaveBeenCalled();
    expect(quotaService.ensureRoom).toHaveBeenCalledWith('u1', prisma, now);
    expect(prisma.advisorMessage.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'm4' },
      data: { blocks: [expect.objectContaining({ answered: ['msi'] })] },
    });
  });

  it('refuses an answer to a question with 429 once nothing is left', async () => {
    const { quotaService, service, prepare } = setup();
    quotaService.ensureRoom.mockRejectedValue(
      new AdvisorQuotaExceeded('month', quota.monthlyResetAt),
    );
    const error = await refused(
      prepare('c1', {
        answer: { questionId: 'purchase_kind', optionIds: ['msi'] },
      }),
    );
    expect(error.status).toBe(429);
    expect(error.body).toMatchObject({ period: 'month' });
    expect(service.isRunning('c1')).toBe(false);
  });

  it('refuses an answer to a question that was not asked', async () => {
    const { prepare } = setup();
    expect(
      (
        await refused(
          prepare('c1', {
            answer: { questionId: 'shared', optionIds: ['no'] },
          }),
        )
      ).status,
    ).toBe(400);
  });

  it('gives the message back when the turn fails, and frees the conversation', async () => {
    const { prisma, loop, quotaService, service, prepare } = setup();
    const turn: PreparedTurn = await prepare('c1', { text: 'hola' });
    loop.run.mockResolvedValue({
      status: 'error',
      errorCode: 'internal',
      text: '',
      parts: [],
      blocks: [],
      facts: {},
      aiModelId: null,
    });
    const events: AdvisorEvent[] = [];
    await service.run(turn, (e) => events.push(e));
    expect(prisma.advisorMessage.update).toHaveBeenCalledWith({
      where: { id: 'mu' },
      data: { counted: false },
    });
    expect(quotaService.refund).toHaveBeenCalledWith(prisma, ['mu']);
    expect(events.map((e) => e.type)).toEqual([
      'turn.start',
      'error',
      'turn.end',
    ]);
    expect(events[2]).toMatchObject({ status: 'error', quota });
    expect(service.isRunning('c1')).toBe(false);
  });

  it('keeps running when the client is gone, and saves the answer', async () => {
    const { prisma, loop, service, prepare } = setup();
    const turn = await prepare('c1', { text: 'hola' });
    loop.run.mockResolvedValue({
      status: 'complete',
      text: 'Hola [[f1]]',
      parts: [],
      blocks: [],
      facts: { f1: { kind: 'percent', value: 3 } },
      aiModelId: 'model-1',
    });
    await service.run(turn, () => {
      throw new Error('socket closed');
    });
    expect(prisma.advisorMessage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ma' },
        data: expect.objectContaining({
          status: 'complete',
          text: 'Hola [[f1]]',
          aiModelId: 'model-1',
        }),
      }),
    );
  });

  it('cancel aborts the running turn of an owned conversation', async () => {
    const { prisma, service, prepare } = setup();
    const turn = await prepare('c1', { text: 'hola' });
    await service.cancel('u1', 'c1');
    expect(turn.controller.signal.aborted).toBe(true);
    prisma.advisorConversation.findFirst.mockResolvedValue(null);
    expect((await refused(service.cancel('u2', 'c1'))).status).toBe(404);
  });
});
