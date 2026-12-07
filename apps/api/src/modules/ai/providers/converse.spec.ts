import type Anthropic from '@anthropic-ai/sdk';
import { AiProvider } from '@finnit/database';
import {
  AiProviderError,
  ChatTurn,
  ConverseRequest,
  ToolDef,
  callIdSequence,
} from './ai-provider';
import { AnthropicProvider } from './anthropic.provider';
import { GoogleProvider, toGeminiSchema } from './google.provider';
import { OpenAiProvider } from './openai.provider';

// Recorded-style fixtures of each provider's tool-calling answers.

const tools: ToolDef[] = [
  {
    name: 'get_cash_flow',
    description: 'Income and spending of a period.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { period: { type: 'string', enum: ['month', 'year'] } },
      required: ['period'],
    },
  },
];

const question: ChatTurn = {
  role: 'user',
  parts: [{ type: 'text', text: 'How am I doing?' }],
};

const request = (
  modelId: string,
  overrides: Partial<ConverseRequest> = {},
): ConverseRequest => ({
  modelId,
  system: 'You are Finnit.',
  messages: [question],
  tools,
  maxTokens: 2000,
  timeoutMs: 5000,
  ...overrides,
});

/** History after one tool call made by `provider` and its result. */
const roundTrip = (
  provider: AiProvider,
  modelId: string,
  origin: { callId?: string; signature?: string } = {},
): ChatTurn[] => [
  question,
  {
    role: 'assistant',
    parts: [
      { type: 'text', text: 'Let me check.' },
      {
        type: 'tool_call',
        id: 'tc_1',
        name: 'get_cash_flow',
        input: { period: 'month' },
        origin: { provider, modelId, ...origin },
      },
    ],
  },
  {
    role: 'user',
    parts: [
      {
        type: 'tool_result',
        callId: 'tc_1',
        name: 'get_cash_flow',
        content: { income: { f: 'f1', v: 1200 } },
      },
    ],
  },
];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** An SSE body delivered in the given raw chunks (split anywhere). */
const sseResponse = (chunks: string[]) =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );

const sse = (events: unknown[]) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');

/** Splits a string in pieces of `size` characters (cuts events in half). */
const pieces = (text: string, size: number) =>
  text.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [];

type FetchMock = jest.Mock<Promise<Response>, Parameters<typeof fetch>>;
const fetchReturning = (response: Response): FetchMock =>
  jest
    .fn<Promise<Response>, Parameters<typeof fetch>>()
    .mockResolvedValue(response);
interface SentBody {
  [key: string]: unknown;
  stream?: boolean;
  input: Record<string, unknown>[];
  contents: { role: string; parts: Record<string, unknown>[] }[];
}
const sentBody = (mock: FetchMock) =>
  JSON.parse(mock.mock.calls[0][1]!.body as string) as SentBody;

describe('callIdSequence', () => {
  it('continues after the highest tc_<n> of the history', () => {
    const next = callIdSequence(roundTrip(AiProvider.openai, 'm'));
    expect([next(), next()]).toEqual(['tc_2', 'tc_3']);
    expect(callIdSequence([question])()).toBe('tc_1');
  });
});

describe('AnthropicProvider.converse', () => {
  const MODEL = 'claude-sonnet-5-5';
  const usage = {
    input_tokens: 40,
    output_tokens: 12,
    cache_read_input_tokens: 900,
    cache_creation_input_tokens: 60,
  };
  const fakeClient = (message: Partial<Anthropic.Messages.Message>) => {
    type Options = { signal?: AbortSignal; maxRetries?: number };
    type Call = [Anthropic.Messages.MessageCreateParams, Options];
    const create = jest.fn<Promise<unknown>, Call>().mockResolvedValue(message);
    const stream = jest.fn<unknown, Call>();
    return {
      client: { messages: { create, stream } } as unknown as Anthropic,
      create,
      stream,
    };
  };
  const sent = (
    create: jest.Mock<
      Promise<unknown>,
      [Anthropic.Messages.MessageCreateParams, unknown]
    >,
  ) => create.mock.calls[0][0];

  it('answers with text, caches the system prompt and maps usage', async () => {
    const { client, create } = fakeClient({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'You saved 12%.', citations: null }],
      usage: usage as Anthropic.Messages.Usage,
    });

    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL),
    );

    expect(result).toEqual({
      stop: 'end',
      text: 'You saved 12%.',
      toolCalls: [],
      parts: [{ type: 'text', text: 'You saved 12%.' }],
      usage: { inputTokens: 1000, outputTokens: 12, cachedTokens: 900 },
    });
    const params = sent(create);
    expect(params.system).toEqual([
      {
        type: 'text',
        text: 'You are Finnit.',
        cache_control: { type: 'ephemeral' },
      },
    ]);
    expect(params.tools).toEqual([
      {
        name: 'get_cash_flow',
        description: 'Income and spending of a period.',
        input_schema: tools[0].parameters,
      },
    ]);
    expect(params.max_tokens).toBe(2000);
    const options = create.mock.calls[0][1];
    expect(options).toEqual(
      expect.objectContaining({ maxRetries: 0, timeout: 5000 }),
    );
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends a tool round trip with the provider ids and gets the final text', async () => {
    const { client, create } = fakeClient({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'All good.', citations: null }],
      usage: usage as Anthropic.Messages.Usage,
    });

    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL, {
        messages: roundTrip(AiProvider.anthropic, MODEL, {
          callId: 'toolu_A',
        }),
      }),
    );

    expect(result.text).toBe('All good.');
    expect(sent(create).messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'How am I doing?' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Let me check.' },
          {
            type: 'tool_use',
            id: 'toolu_A',
            name: 'get_cash_flow',
            input: { period: 'month' },
          },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_A',
            content: '{"income":{"f":"f1","v":1200}}',
          },
        ],
      },
    ]);
  });

  it('uses the server id for calls another provider made', async () => {
    const { client, create } = fakeClient({
      stop_reason: 'end_turn',
      content: [],
      usage: usage as Anthropic.Messages.Usage,
    });
    const history = roundTrip(AiProvider.openai, 'gpt-5', {
      callId: 'call_X',
    });
    (history[2].parts[0] as { isError?: boolean }).isError = true;

    await new AnthropicProvider(undefined, client).converse(
      request(MODEL, { messages: history }),
    );

    const messages = sent(create).messages;
    expect(messages[1].content).toContainEqual(
      expect.objectContaining({ type: 'tool_use', id: 'tc_1' }),
    );
    expect(messages[2].content).toEqual([
      expect.objectContaining({
        tool_use_id: 'tc_1',
        is_error: true,
      }),
    ]);
  });

  it('maps parallel tool calls to new server ids and keeps the thinking', async () => {
    const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
    const { client } = fakeClient({
      stop_reason: 'tool_use',
      content: [
        thinking as Anthropic.Messages.ThinkingBlock,
        {
          type: 'tool_use',
          id: 'toolu_B',
          name: 'get_cash_flow',
          input: { period: 'month' },
        } as Anthropic.Messages.ToolUseBlock,
        {
          type: 'tool_use',
          id: 'toolu_C',
          name: 'get_cash_flow',
          input: { period: 'year' },
        } as Anthropic.Messages.ToolUseBlock,
      ],
      usage: usage as Anthropic.Messages.Usage,
    });

    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL, {
        messages: roundTrip(AiProvider.anthropic, MODEL, {
          callId: 'toolu_A',
        }),
      }),
    );

    expect(result.stop).toBe('tool_use');
    expect(result.toolCalls).toEqual([
      {
        type: 'tool_call',
        id: 'tc_2',
        name: 'get_cash_flow',
        input: { period: 'month' },
        origin: { provider: 'anthropic', modelId: MODEL, callId: 'toolu_B' },
      },
      {
        type: 'tool_call',
        id: 'tc_3',
        name: 'get_cash_flow',
        input: { period: 'year' },
        origin: { provider: 'anthropic', modelId: MODEL, callId: 'toolu_C' },
      },
    ]);
    expect(result.parts[0]).toEqual({
      type: 'reasoning',
      provider: 'anthropic',
      modelId: MODEL,
      data: thinking,
    });
  });

  it('replays thinking only to the model that wrote it', async () => {
    const { client, create } = fakeClient({
      stop_reason: 'end_turn',
      content: [],
      usage: usage as Anthropic.Messages.Usage,
    });
    const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
    const history: ChatTurn[] = [
      question,
      {
        role: 'assistant',
        parts: [
          {
            type: 'reasoning',
            provider: AiProvider.anthropic,
            modelId: MODEL,
            data: thinking,
          },
          { type: 'text', text: 'Hi' },
        ],
      },
      { role: 'user', parts: [{ type: 'text', text: 'More' }] },
    ];
    const provider = new AnthropicProvider(undefined, client);

    await provider.converse(request(MODEL, { messages: history }));
    await provider.converse(request('claude-haiku-5-5', { messages: history }));

    expect(sent(create).messages[1].content).toEqual([
      thinking,
      { type: 'text', text: 'Hi' },
    ]);
    expect(create.mock.calls[1][0].messages[1].content).toEqual([
      { type: 'text', text: 'Hi' },
    ]);
  });

  it('stops at max_tokens without the cut-off call', async () => {
    const { client } = fakeClient({
      stop_reason: 'max_tokens',
      content: [
        { type: 'text', text: 'Partial', citations: null },
        {
          type: 'tool_use',
          id: 'toolu_D',
          name: 'get_cash_flow',
          input: {},
        } as Anthropic.Messages.ToolUseBlock,
      ],
      usage: usage as Anthropic.Messages.Usage,
    });

    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL),
    );

    expect(result.stop).toBe('max_tokens');
    expect(result.toolCalls).toEqual([]);
    expect(result.parts).toEqual([{ type: 'text', text: 'Partial' }]);
  });

  it('maps a refusal', async () => {
    const { client } = fakeClient({
      stop_reason: 'refusal',
      content: [],
      usage: usage as Anthropic.Messages.Usage,
    });
    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL),
    );
    expect(result.stop).toBe('refused');
  });

  it('streams text deltas and still assembles tool calls', async () => {
    const final = {
      stop_reason: 'tool_use',
      content: [
        { type: 'text', text: 'Checking…', citations: null },
        {
          type: 'tool_use',
          id: 'toolu_E',
          name: 'get_cash_flow',
          input: { period: 'month' },
        },
      ],
      usage,
    };
    const handlers: Record<string, (delta: string) => void> = {};
    const fakeStream: { on: jest.Mock; finalMessage: jest.Mock } = {
      on: jest.fn((event: string, handler: (delta: string) => void) => {
        handlers[event] = handler;
        return fakeStream;
      }),
      finalMessage: jest.fn(() => {
        handlers.text?.('Check');
        handlers.text?.('ing…');
        return Promise.resolve(final);
      }),
    };
    const { client, create, stream } = fakeClient({});
    stream.mockReturnValue(fakeStream);
    const deltas: string[] = [];

    const result = await new AnthropicProvider(undefined, client).converse(
      request(MODEL, { onTextDelta: (text) => deltas.push(text) }),
    );

    expect(create).not.toHaveBeenCalled();
    expect(stream.mock.calls[0][1]).toEqual(
      expect.objectContaining({ maxRetries: 0 }),
    );
    expect(deltas).toEqual(['Check', 'ing…']);
    expect(result.stop).toBe('tool_use');
    expect(result.text).toBe('Checking…');
    expect(result.toolCalls.map((call) => call.id)).toEqual(['tc_1']);
  });

  it('wraps SDK errors', async () => {
    const create = jest
      .fn<Promise<unknown>, []>()
      .mockRejectedValue(new Error('overloaded'));
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(
      new AnthropicProvider(undefined, client).converse(request(MODEL)),
    ).rejects.toThrow(new AiProviderError(AiProvider.anthropic, 'overloaded'));
  });
});

describe('OpenAiProvider.converse', () => {
  const MODEL = 'gpt-5-mini';
  const usage = {
    input_tokens: 1500,
    output_tokens: 80,
    input_tokens_details: { cached_tokens: 1024 },
  };
  const message = (text: string) => ({
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text, annotations: [] }],
  });
  const functionCall = (callId: string, args: string) => ({
    type: 'function_call',
    id: `fc_${callId}`,
    call_id: callId,
    name: 'get_cash_flow',
    arguments: args,
    status: 'completed',
  });

  it('answers with text and sends the Responses API shape', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({ status: 'completed', output: [message('Fine')], usage }),
    );

    const result = await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL),
    );

    expect(result).toEqual({
      stop: 'end',
      text: 'Fine',
      toolCalls: [],
      parts: [{ type: 'text', text: 'Fine' }],
      usage: { inputTokens: 1500, outputTokens: 80, cachedTokens: 1024 },
    });
    const body = sentBody(fetchFn);
    expect(body).toEqual({
      model: MODEL,
      instructions: 'You are Finnit.',
      input: [{ role: 'user', content: 'How am I doing?' }],
      tools: [
        {
          type: 'function',
          name: 'get_cash_flow',
          description: 'Income and spending of a period.',
          parameters: tools[0].parameters,
          strict: false,
        },
      ],
      max_output_tokens: 2000,
      store: false,
    });
    expect(fetchFn.mock.calls[0][1]!.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends a tool round trip as function_call / function_call_output', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({ status: 'completed', output: [message('Done')], usage }),
    );

    await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL, {
        messages: roundTrip(AiProvider.openai, MODEL, { callId: 'call_A' }),
      }),
    );

    expect(sentBody(fetchFn).input).toEqual([
      { role: 'user', content: 'How am I doing?' },
      { role: 'assistant', content: 'Let me check.' },
      {
        type: 'function_call',
        call_id: 'call_A',
        name: 'get_cash_flow',
        arguments: '{"period":"month"}',
      },
      {
        type: 'function_call_output',
        call_id: 'call_A',
        output: '{"income":{"f":"f1","v":1200}}',
      },
    ]);
  });

  it('maps parallel function calls to server ids', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({
        status: 'completed',
        output: [
          { type: 'reasoning', id: 'rs_1', summary: [] },
          functionCall('call_B', '{"period":"month"}'),
          functionCall('call_C', '{"period":"year"}'),
        ],
        usage,
      }),
    );

    const result = await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL, {
        messages: roundTrip(AiProvider.anthropic, 'claude', {
          callId: 'toolu_A',
        }),
      }),
    );

    expect(result.stop).toBe('tool_use');
    expect(result.toolCalls).toEqual([
      {
        type: 'tool_call',
        id: 'tc_2',
        name: 'get_cash_flow',
        input: { period: 'month' },
        origin: { provider: 'openai', modelId: MODEL, callId: 'call_B' },
      },
      {
        type: 'tool_call',
        id: 'tc_3',
        name: 'get_cash_flow',
        input: { period: 'year' },
        origin: { provider: 'openai', modelId: MODEL, callId: 'call_C' },
      },
    ]);
    // Anthropic's call goes out with our id.
    expect(sentBody(fetchFn).input[2]).toEqual(
      expect.objectContaining({ type: 'function_call', call_id: 'tc_1' }),
    );
  });

  it('maps max_output_tokens to max_tokens', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [message('Cut'), functionCall('call_D', '{"per')],
        usage,
      }),
    );
    const result = await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL),
    );
    expect(result.stop).toBe('max_tokens');
    expect(result.toolCalls).toEqual([]);
    expect(result.text).toBe('Cut');
  });

  it('maps a refusal', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'refusal', refusal: 'I can’t help with that.' }],
          },
        ],
        usage,
      }),
    );
    const result = await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL),
    );
    expect(result.stop).toBe('refused');
  });

  it('streams text deltas and assembles tool calls from the stream', async () => {
    const events = sse([
      { type: 'response.created', response: { status: 'in_progress' } },
      { type: 'response.output_text.delta', delta: 'Let me ' },
      { type: 'response.output_text.delta', delta: 'check.' },
      {
        type: 'response.output_item.done',
        item: functionCall('call_E', '{"period":"month"}'),
      },
      {
        type: 'response.completed',
        response: {
          status: 'completed',
          output: [
            message('Let me check.'),
            functionCall('call_E', '{"period":"month"}'),
          ],
          usage,
        },
      },
    ]);
    const fetchFn = fetchReturning(sseResponse(pieces(events, 37)));
    const deltas: string[] = [];

    const result = await new OpenAiProvider('sk-test', fetchFn).converse(
      request(MODEL, { onTextDelta: (text) => deltas.push(text) }),
    );

    expect(sentBody(fetchFn).stream).toBe(true);
    expect(deltas).toEqual(['Let me ', 'check.']);
    expect(result.text).toBe('Let me check.');
    expect(result.stop).toBe('tool_use');
    expect(result.toolCalls[0]).toEqual(
      expect.objectContaining({ id: 'tc_1', input: { period: 'month' } }),
    );
    expect(result.usage.cachedTokens).toBe(1024);
  });

  it('fails on a failed stream', async () => {
    const fetchFn = fetchReturning(
      sseResponse([
        sse([
          {
            type: 'response.failed',
            response: { error: { message: 'server_error' } },
          },
        ]),
      ]),
    );
    await expect(
      new OpenAiProvider('sk-test', fetchFn).converse(
        request(MODEL, { onTextDelta: () => undefined }),
      ),
    ).rejects.toThrow('openai: server_error');
  });

  it('reports HTTP errors', async () => {
    const fetchFn = fetchReturning(
      jsonResponse({ error: { message: 'Rate limit' } }, 429),
    );
    await expect(
      new OpenAiProvider('sk-test', fetchFn).converse(request(MODEL)),
    ).rejects.toThrow('openai: HTTP 429: Rate limit');
  });
});

describe('GoogleProvider.converse', () => {
  const MODEL = 'gemini-2.5-flash';
  const usageMetadata = {
    promptTokenCount: 2000,
    candidatesTokenCount: 50,
    thoughtsTokenCount: 30,
    cachedContentTokenCount: 1500,
  };
  const answer = (parts: unknown[], finishReason = 'STOP') => ({
    candidates: [{ finishReason, content: { role: 'model', parts } }],
    usageMetadata,
  });

  it('answers with text and sends the generateContent shape', async () => {
    const fetchFn = fetchReturning(
      jsonResponse(
        answer([{ text: 'thinking…', thought: true }, { text: 'Fine' }]),
      ),
    );

    const result = await new GoogleProvider('g-key', fetchFn).converse(
      request(MODEL),
    );

    expect(result).toEqual({
      stop: 'end',
      text: 'Fine',
      toolCalls: [],
      parts: [{ type: 'text', text: 'Fine' }],
      usage: { inputTokens: 2000, outputTokens: 80, cachedTokens: 1500 },
    });
    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(sentBody(fetchFn)).toEqual({
      systemInstruction: { parts: [{ text: 'You are Finnit.' }] },
      contents: [{ role: 'user', parts: [{ text: 'How am I doing?' }] }],
      tools: [
        {
          functionDeclarations: [
            {
              name: 'get_cash_flow',
              description: 'Income and spending of a period.',
              parameters: {
                type: 'object',
                properties: {
                  period: { type: 'string', enum: ['month', 'year'] },
                },
                required: ['period'],
              },
            },
          ],
        },
      ],
      generationConfig: { maxOutputTokens: 2000 },
    });
  });

  it('sends a tool round trip as functionCall / functionResponse', async () => {
    const fetchFn = fetchReturning(jsonResponse(answer([{ text: 'Done' }])));

    await new GoogleProvider('g-key', fetchFn).converse(
      request(MODEL, {
        messages: roundTrip(AiProvider.google, MODEL, { signature: 'c2ln' }),
      }),
    );

    expect(sentBody(fetchFn).contents).toEqual([
      { role: 'user', parts: [{ text: 'How am I doing?' }] },
      {
        role: 'model',
        parts: [
          { text: 'Let me check.' },
          {
            functionCall: { name: 'get_cash_flow', args: { period: 'month' } },
            thoughtSignature: 'c2ln',
          },
        ],
      },
      {
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: 'get_cash_flow',
              response: { output: { income: { f: 'f1', v: 1200 } } },
            },
          },
        ],
      },
    ]);
  });

  it('gives Gemini 3 a placeholder signature for calls it did not make', async () => {
    const fetchFn = fetchReturning(jsonResponse(answer([{ text: 'Done' }])));

    await new GoogleProvider('g-key', fetchFn).converse(
      request('gemini-3-pro', {
        messages: roundTrip(AiProvider.anthropic, 'claude', {
          callId: 'toolu_A',
        }),
      }),
    );

    expect(sentBody(fetchFn).contents[1].parts[1]).toEqual({
      functionCall: { name: 'get_cash_flow', args: { period: 'month' } },
      thoughtSignature: 'skip_thought_signature_validator',
    });
  });

  it('generates ids for parallel function calls and keeps the signature', async () => {
    const fetchFn = fetchReturning(
      jsonResponse(
        answer([
          {
            functionCall: { name: 'get_cash_flow', args: { period: 'month' } },
            thoughtSignature: 'c2ln',
          },
          { functionCall: { name: 'get_cash_flow', args: { period: 'year' } } },
        ]),
      ),
    );

    const result = await new GoogleProvider('g-key', fetchFn).converse(
      request(MODEL),
    );

    expect(result.stop).toBe('tool_use');
    expect(result.toolCalls).toEqual([
      {
        type: 'tool_call',
        id: 'tc_1',
        name: 'get_cash_flow',
        input: { period: 'month' },
        origin: { provider: 'google', modelId: MODEL, signature: 'c2ln' },
      },
      {
        type: 'tool_call',
        id: 'tc_2',
        name: 'get_cash_flow',
        input: { period: 'year' },
        origin: { provider: 'google', modelId: MODEL },
      },
    ]);
  });

  it('maps MAX_TOKENS, safety stops and blocked prompts', async () => {
    const run = async (body: unknown) =>
      new GoogleProvider('g-key', fetchReturning(jsonResponse(body))).converse(
        request(MODEL),
      );

    expect((await run(answer([{ text: 'Cut' }], 'MAX_TOKENS'))).stop).toBe(
      'max_tokens',
    );
    expect((await run(answer([], 'SAFETY'))).stop).toBe('refused');
    expect(
      (await run({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }))
        .stop,
    ).toBe('refused');
    await expect(run(answer([], 'MALFORMED_FUNCTION_CALL'))).rejects.toThrow(
      AiProviderError,
    );
  });

  it('streams text deltas and assembles function calls', async () => {
    const events = sse([
      {
        candidates: [{ content: { role: 'model', parts: [{ text: 'Let ' }] } }],
      },
      {
        candidates: [
          { content: { role: 'model', parts: [{ text: 'me check.' }] } },
        ],
      },
      {
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: {
                    name: 'get_cash_flow',
                    args: { period: 'month' },
                  },
                },
              ],
            },
          },
        ],
        usageMetadata,
      },
    ]).replace(/\n\n/g, '\r\n\r\n');
    const fetchFn = fetchReturning(sseResponse(pieces(events, 23)));
    const deltas: string[] = [];

    const result = await new GoogleProvider('g-key', fetchFn).converse(
      request(MODEL, { onTextDelta: (text) => deltas.push(text) }),
    );

    expect(fetchFn.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
    );
    expect(deltas).toEqual(['Let ', 'me check.']);
    expect(result.parts[0]).toEqual({ type: 'text', text: 'Let me check.' });
    expect(result.stop).toBe('tool_use');
    expect(result.toolCalls[0]).toEqual(
      expect.objectContaining({ id: 'tc_1', input: { period: 'month' } }),
    );
    expect(result.usage.outputTokens).toBe(80);
  });
});

describe('toGeminiSchema', () => {
  it('drops unions, const, $ref and unsupported formats but keeps property names', () => {
    expect(
      toGeminiSchema({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        additionalProperties: false,
        properties: {
          format: { type: 'string', format: 'email' },
          const: { type: 'string', const: 'x' },
          when: { type: 'string', format: 'date-time' },
          ref: { $ref: '#/$defs/x', type: 'string' },
          either: { anyOf: [{ type: 'string' }], type: 'string' },
          list: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              oneOf: [],
              properties: { n: { type: 'integer', format: 'int64' } },
            },
          },
        },
        $defs: { x: { type: 'string' } },
      }),
    ).toEqual({
      type: 'object',
      properties: {
        format: { type: 'string' },
        const: { type: 'string' },
        when: { type: 'string', format: 'date-time' },
        ref: { type: 'string' },
        either: { type: 'string' },
        list: {
          type: 'array',
          items: {
            type: 'object',
            properties: { n: { type: 'integer', format: 'int64' } },
          },
        },
      },
    });
  });
});
