import type { AdvisorEvent } from '@finnit/rules/advisor-events';
import { NoUsableAiModelError } from '../ai/ai-models.service';
import type {
  ConverseResult,
  ToolCallPart,
  ToolResultPart,
} from '../ai/providers/ai-provider';
import {
  ConversationLoopService,
  MAX_ROUNDS,
  MAX_TOOL_CALLS_PER_ROUND,
  type LoopInput,
} from './conversation-loop.service';
import { FactRegistry, RefRegistry, ToolInputError } from './facts';
import type { AdvisorTool } from './tools/tool.types';

const model = {
  id: 'model-1',
  provider: 'anthropic',
  modelId: 'claude-x',
  label: 'Claude',
};

function reply(
  text: string,
  calls: ToolCallPart[] = [],
  stop?: ConverseResult['stop'],
) {
  return {
    model,
    result: {
      stop: stop ?? (calls.length ? 'tool_use' : 'end'),
      text,
      toolCalls: calls,
      parts: [...(text ? [{ type: 'text' as const, text }] : []), ...calls],
      usage: { inputTokens: 100, outputTokens: 20, cachedTokens: 0 },
    } satisfies ConverseResult,
  };
}

const call = (
  id: string,
  name: string,
  input: Record<string, unknown> = {},
): ToolCallPart => ({
  type: 'tool_call',
  id,
  name,
  input,
});

function healthTool(): AdvisorTool {
  return {
    name: 'get_financial_health',
    description: 'health',
    parameters: { type: 'object', properties: {} },
    run: (ctx) =>
      Promise.resolve({
        data: { score: ctx.facts.number(70, 'points') },
        blocks: [{ id: ctx.facts.blockId(), kind: 'kpis', items: [] }],
      }),
  };
}

function setup(tools: AdvisorTool[]) {
  const ai = { converse: jest.fn() };
  const prisma = {
    advisorUsage: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const byName = new Map(tools.map((t) => [t.name as string, t]));
  const registry = {
    get: (name: string) => byName.get(name),
    definitions: () =>
      tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
      })),
  };
  const service = new ConversationLoopService(
    prisma as never,
    ai as never,
    registry as never,
  );
  const events: AdvisorEvent[] = [];
  const controller = new AbortController();
  const input: LoopInput = {
    userId: 'u1',
    locale: 'es',
    today: '2026-12-07',
    privacyUnlocked: false,
    conversationId: 'c1',
    messageId: 'm2',
    history: [],
    userTurn: { role: 'user', parts: [{ type: 'text', text: '¿Cómo estoy?' }] },
    facts: new FactRegistry(),
    refs: new RefRegistry(),
    answers: new Map(),
    signal: controller.signal,
    emit: (e) => events.push(e),
  };
  return { ai, prisma, service, events, input, controller };
}

describe('ConversationLoopService', () => {
  it('runs a tool round trip and cites only known facts and blocks', async () => {
    const { ai, prisma, service, events, input } = setup([healthTool()]);
    ai.converse
      .mockResolvedValueOnce(
        reply('Reviso.', [call('tc_1', 'get_financial_health')]),
      )
      .mockResolvedValueOnce(
        reply('Tu puntaje es [[f1]] [[f9]].\n[[block:b1]] 123'),
      );

    const out = await service.run(input);

    expect(out.status).toBe('complete');
    expect(out.text).toBe(
      'Reviso.\n\nTu puntaje es [[f1]] .\n[[block:b1]] 123',
    );
    expect(out.parts.map((t) => t.role)).toEqual([
      'assistant',
      'user',
      'assistant',
    ]);
    const result = out.parts[1].parts[0] as ToolResultPart;
    expect(result).toMatchObject({
      type: 'tool_result',
      callId: 'tc_1',
      name: 'get_financial_health',
    });
    expect(result.content).toEqual({
      score: { f: 'f1', v: 70, unit: 'points' },
    });
    expect(out.facts).toEqual({
      f1: { kind: 'number', value: 70, unit: 'points' },
    });
    expect(out.blocks.map((b) => b.id)).toEqual(['b1']);
    expect(out.aiModelId).toBe('model-1');
    expect(events.map((e) => e.type)).toEqual([
      'tool.start',
      'tool.end',
      'facts',
      'block',
      'text',
    ]);
    // The second call sees the assistant turn and the results, as returned.
    const second = ai.converse.mock.calls[1][0];
    expect(second.messages).toHaveLength(3);
    expect(second.maxTokens).toBe(1500);
    expect(ai.converse.mock.calls[0][1]).toEqual({
      feature: 'financial_advisor',
    });
    const rows = prisma.advisorUsage.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      status: 'ok',
      inputTokens: 100,
      flags: { strayDigits: 1 },
    });
  });

  it('stops after MAX_ROUNDS model calls', async () => {
    const { ai, service, input } = setup([healthTool()]);
    let n = 0;
    ai.converse.mockImplementation(() =>
      Promise.resolve(reply('', [call(`tc_${++n}`, 'get_financial_health')])),
    );
    const out = await service.run(input);
    expect(ai.converse).toHaveBeenCalledTimes(MAX_ROUNDS);
    expect(out.status).toBe('complete');
    expect(out.blocks).toHaveLength(MAX_ROUNDS);
  });

  it('runs a round of tools in parallel and refuses calls over the limit', async () => {
    let running = 0;
    let peak = 0;
    const slow: AdvisorTool = {
      name: 'get_cash_flow',
      description: '',
      parameters: {},
      run: async () => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((r) => setTimeout(r, 5));
        running -= 1;
        return { data: { ok: true } };
      },
    };
    const { ai, service, input } = setup([slow]);
    const calls = Array.from({ length: MAX_TOOL_CALLS_PER_ROUND + 1 }, (_, i) =>
      call(`tc_${i + 1}`, 'get_cash_flow', { period: 'this_month' }),
    );
    ai.converse
      .mockResolvedValueOnce(reply('', calls))
      .mockResolvedValueOnce(reply('Listo.'));
    const out = await service.run(input);
    expect(peak).toBe(MAX_TOOL_CALLS_PER_ROUND);
    const results = out.parts[1].parts as ToolResultPart[];
    expect(results).toHaveLength(MAX_TOOL_CALLS_PER_ROUND + 1);
    expect(results[MAX_TOOL_CALLS_PER_ROUND].isError).toBe(true);
  });

  it('turns tool failures into error results the model sees', async () => {
    const bad: AdvisorTool = {
      name: 'get_card_status',
      description: '',
      parameters: {},
      run: () =>
        Promise.reject(
          new ToolInputError('Unknown credit card reference "c9"'),
        ),
    };
    const broken: AdvisorTool = {
      name: 'get_goals_status',
      description: '',
      parameters: {},
      run: () => Promise.reject(new Error('db down')),
    };
    const { ai, service, events, input } = setup([bad, broken]);
    ai.converse
      .mockResolvedValueOnce(
        reply('', [
          call('tc_1', 'get_card_status'),
          call('tc_2', 'get_goals_status'),
          call('tc_3', 'nope'),
        ]),
      )
      .mockResolvedValueOnce(reply('No pude.'));
    const out = await service.run(input);
    const results = out.parts[1].parts as ToolResultPart[];
    expect(results.every((r) => r.isError)).toBe(true);
    expect(results[0].content).toEqual({
      error: 'Unknown credit card reference "c9"',
    });
    expect((results[1].content as { error: string }).error).not.toContain(
      'db down',
    );
    expect(results[2].content).toEqual({ error: 'Unknown tool nope' });
    expect(
      events
        .filter((e) => e.type === 'tool.end')
        .every((e) => e.type === 'tool.end' && !e.ok),
    ).toBe(true);
  });

  it('ends the turn after ask_user', async () => {
    const ask: AdvisorTool = {
      name: 'ask_user',
      description: '',
      parameters: {},
      run: (ctx) =>
        Promise.resolve({
          data: { asked: 'purchase_kind' },
          blocks: [
            {
              id: ctx.facts.blockId(),
              kind: 'question',
              questionId: 'purchase_kind',
              prompt: { key: 'k' },
              options: [],
              multi: false,
            },
          ],
          endsTurn: true,
        }),
    };
    const { ai, service, events, input } = setup([ask]);
    ai.converse.mockResolvedValueOnce(
      reply('¿Cómo lo pagarías?', [
        call('tc_1', 'ask_user', { questionId: 'purchase_kind' }),
      ]),
    );
    const out = await service.run(input);
    expect(ai.converse).toHaveBeenCalledTimes(1);
    expect(out.status).toBe('complete');
    expect(out.parts.map((t) => t.role)).toEqual(['assistant', 'user']);
    expect(events.some((e) => e.type === 'block')).toBe(true);
  });

  it("keeps facts and blocks of the conversation's earlier messages", async () => {
    const { ai, service, input } = setup([]);
    ai.converse.mockResolvedValueOnce(
      reply('Como te dije, [[f3]] y [[block:b2]]; no [[f4]] ni [[block:b5]].'),
    );
    const out = await service.run({
      ...input,
      facts: new FactRegistry(3, 2),
      known: { facts: new Set(['f1', 'f3']), blocks: new Set(['b2']) },
    });
    expect(out.text).toBe('Como te dije, [[f3]] y [[block:b2]]; no  ni .');
  });

  it('keeps a refusal as the answer', async () => {
    const { ai, service, input } = setup([]);
    ai.converse.mockResolvedValueOnce(
      reply(
        'Solo puedo ayudarte con tus finanzas y con Finnit.',
        [],
        'refused',
      ),
    );
    const out = await service.run(input);
    expect(out).toMatchObject({
      status: 'complete',
      text: 'Solo puedo ayudarte con tus finanzas y con Finnit.',
    });
  });

  it('streams text deltas and separates rounds', async () => {
    const { ai, service, events, input } = setup([healthTool()]);
    ai.converse
      .mockImplementationOnce((req: { onTextDelta: (t: string) => void }) => {
        req.onTextDelta('Reviso.');
        return Promise.resolve(
          reply('Reviso.', [call('tc_1', 'get_financial_health')]),
        );
      })
      .mockImplementationOnce((req: { onTextDelta: (t: string) => void }) => {
        req.onTextDelta('Listo.');
        return Promise.resolve(reply('Listo.'));
      });
    await service.run(input);
    const deltas = events
      .filter((e) => e.type === 'text.delta')
      .map((e) => (e as { text: string }).text);
    expect(deltas).toEqual(['Reviso.', '\n\n', 'Listo.']);
  });

  it('is cancelled when the signal aborts', async () => {
    const { ai, service, input, controller } = setup([]);
    ai.converse.mockImplementation((req: { signal: AbortSignal }) => {
      controller.abort();
      return Promise.reject(
        Object.assign(new Error('aborted'), {
          name: 'AbortError',
          aborted: req.signal.aborted,
        }),
      );
    });
    const out = await service.run(input);
    expect(out.status).toBe('cancelled');
  });

  it('times out a slow turn', async () => {
    const { ai, service, input } = setup([]);
    ai.converse.mockImplementation(
      (req: { signal: AbortSignal }) =>
        new Promise((_, reject) =>
          req.signal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          ),
        ),
    );
    const out = await service.run({ ...input, turnTimeoutMs: 20 });
    expect(out).toMatchObject({ status: 'error', errorCode: 'timeout' });
  });

  it('reports ai_unavailable without a usable model', async () => {
    const { ai, service, input } = setup([]);
    ai.converse.mockRejectedValue(new NoUsableAiModelError('none'));
    const out = await service.run(input);
    expect(out).toMatchObject({ status: 'error', errorCode: 'ai_unavailable' });
  });
});
