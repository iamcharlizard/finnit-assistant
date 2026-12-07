import { AiProvider } from '@finnit/database';
import {
  AiProviderClient,
  AiProviderError,
  AssistantPart,
  ChatTurn,
  ConverseRequest,
  ConverseResult,
  ConverseStop,
  JsonSchema,
  PdfExtractionRequest,
  TextExtractionRequest,
  ToolCallPart,
  callIdSequence,
  callSignal,
  callsById,
  describeHttpError,
  parseJson,
  parseToolInput,
  resultText,
} from './ai-provider';
import { parseSseJson, readSse } from './sse';

const ENDPOINT = 'https://api.openai.com/v1/responses';
const TIMEOUT_MS = 180_000;

interface ResponsesApiResult {
  status?: string;
  incomplete_details?: { reason?: string } | null;
  output?: {
    type: string;
    content?: { type: string; text?: string; refusal?: string }[];
    /** function_call items. */
    call_id?: string;
    name?: string;
    arguments?: string;
  }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { cached_tokens?: number } | null;
  } | null;
  error?: { message?: string } | null;
}

interface ResponsesStreamEvent {
  type: string;
  delta?: string;
  message?: string;
  response?: ResponsesApiResult;
}

/**
 * OpenAI Responses API: PDF as an `input_file` (or plain `input_text`),
 * answer as JSON-schema output.
 */
export class OpenAiProvider implements AiProviderClient {
  readonly provider = AiProvider.openai;
  readonly apiKeyEnv = 'OPENAI_API_KEY';

  constructor(
    private readonly apiKey = process.env.OPENAI_API_KEY,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async extractFromPdf(request: PdfExtractionRequest): Promise<unknown> {
    return this.call(request, [
      {
        type: 'input_file',
        filename: 'statement.pdf',
        file_data: `data:application/pdf;base64,${request.pdf.toString('base64')}`,
      },
      { type: 'input_text', text: request.prompt },
    ]);
  }

  async extractFromText(request: TextExtractionRequest): Promise<unknown> {
    return this.call(
      request,
      [
        { type: 'input_text', text: request.prompt },
        { type: 'input_text', text: request.text },
      ],
      request.timeoutMs,
    );
  }

  async converse(request: ConverseRequest): Promise<ConverseResult> {
    if (!this.apiKey) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }
    const stream = Boolean(request.onTextDelta);
    let response: Response;
    try {
      response = await this.fetchFn(ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.apiKey}`,
        },
        signal: callSignal(request),
        body: JSON.stringify({
          model: request.modelId,
          instructions: request.system,
          input: toResponsesInput(request.messages),
          ...(request.tools.length > 0 && {
            tools: request.tools.map((tool) => ({
              type: 'function',
              name: tool.name,
              description: tool.description,
              parameters: tool.parameters,
              strict: false,
            })),
          }),
          max_output_tokens: request.maxTokens,
          store: false,
          ...(stream && { stream: true }),
        }),
      });
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    if (!response.ok) {
      throw new AiProviderError(
        this.provider,
        await describeHttpError(response),
      );
    }

    let result: ResponsesApiResult;
    try {
      result = stream
        ? await this.readStream(response, request.onTextDelta!)
        : ((await response.json()) as ResponsesApiResult);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    return fromResponsesResult(
      result,
      request.modelId,
      request.newCallId ?? callIdSequence(request.messages),
    );
  }

  /** Reports text deltas; returns the final response object. */
  private async readStream(
    response: Response,
    onTextDelta: (text: string) => void,
  ): Promise<ResponsesApiResult> {
    if (!response.body) {
      throw new AiProviderError(this.provider, 'the stream has no body');
    }
    for await (const data of readSse(response.body)) {
      const event = parseSseJson<ResponsesStreamEvent>(data);
      if (!event) continue;
      if (event.type === 'response.output_text.delta' && event.delta) {
        onTextDelta(event.delta);
      } else if (
        event.type === 'response.completed' ||
        event.type === 'response.incomplete'
      ) {
        if (event.response) return event.response;
      } else if (event.type === 'response.failed') {
        throw new AiProviderError(
          this.provider,
          event.response?.error?.message ?? 'the response failed',
        );
      } else if (event.type === 'error') {
        throw new AiProviderError(
          this.provider,
          event.message ?? 'stream error',
        );
      }
    }
    throw new AiProviderError(this.provider, 'the stream ended early');
  }

  private async call(
    request: { modelId: string; schema: JsonSchema; schemaName: string },
    content: Record<string, unknown>[],
    timeoutMs = TIMEOUT_MS,
  ): Promise<unknown> {
    if (!this.apiKey) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }

    let response: Response;
    try {
      response = await this.fetchFn(ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.apiKey}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          model: request.modelId,
          input: [{ role: 'user', content }],
          text: {
            format: {
              type: 'json_schema',
              name: request.schemaName,
              schema: request.schema,
              strict: false,
            },
          },
        }),
      });
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    if (!response.ok) {
      throw new AiProviderError(
        this.provider,
        await describeHttpError(response),
      );
    }

    const result = (await response.json()) as ResponsesApiResult;
    if (result.status === 'incomplete') {
      throw new AiProviderError(
        this.provider,
        `incomplete answer (${result.incomplete_details?.reason ?? 'unknown'})`,
      );
    }
    const parts = (result.output ?? [])
      .filter((item) => item.type === 'message')
      .flatMap((item) => item.content ?? []);
    const refusal = parts.find((part) => part.refusal);
    if (refusal) {
      throw new AiProviderError(this.provider, 'the model refused the request');
    }
    const text = parts
      .filter((part) => part.type === 'output_text')
      .map((part) => part.text ?? '')
      .join('');
    if (!text) {
      throw new AiProviderError(this.provider, 'the answer has no data');
    }
    return parseJson(this.provider, text);
  }
}

/** Neutral history → Responses API `input` items. */
export function toResponsesInput(turns: ChatTurn[]): Record<string, unknown>[] {
  const calls = callsById(turns);
  const wireId = (id: string) => {
    const origin = calls.get(id)?.origin;
    return origin?.provider === AiProvider.openai && origin.callId
      ? origin.callId
      : id;
  };
  const items: Record<string, unknown>[] = [];
  for (const turn of turns) {
    for (const part of turn.parts) {
      if (part.type === 'text') {
        if (part.text) items.push({ role: turn.role, content: part.text });
      } else if (part.type === 'tool_call') {
        items.push({
          type: 'function_call',
          call_id: wireId(part.id),
          name: part.name,
          arguments: JSON.stringify(part.input),
        });
      } else if (part.type === 'tool_result') {
        items.push({
          type: 'function_call_output',
          call_id: wireId(part.callId),
          output: part.isError
            ? JSON.stringify({ error: part.content ?? null })
            : resultText(part),
        });
      }
      // Reasoning parts are another provider's: OpenAI runs stateless
      // (store: false) without its own reasoning items.
    }
  }
  return items;
}

/** Responses API result → neutral result, with server ids for new calls. */
export function fromResponsesResult(
  result: ResponsesApiResult,
  modelId: string,
  newCallId: () => string,
): ConverseResult {
  const parts: AssistantPart[] = [];
  const toolCalls: ToolCallPart[] = [];
  let refused = false;
  // A cut-off answer may end in half a call: don't parse its arguments.
  const incomplete = result.status === 'incomplete';
  for (const item of result.output ?? []) {
    if (item.type === 'message') {
      for (const content of item.content ?? []) {
        if (content.type === 'refusal' || content.refusal) refused = true;
        else if (content.type === 'output_text' && content.text) {
          parts.push({ type: 'text', text: content.text });
        }
      }
    } else if (item.type === 'function_call' && item.name && !incomplete) {
      const call: ToolCallPart = {
        type: 'tool_call',
        id: newCallId(),
        name: item.name,
        input: parseToolInput(AiProvider.openai, item.arguments ?? ''),
        origin: { provider: AiProvider.openai, modelId, callId: item.call_id },
      };
      parts.push(call);
      toolCalls.push(call);
    }
  }
  const reason = result.incomplete_details?.reason;
  const stop: ConverseStop =
    refused || reason === 'content_filter'
      ? 'refused'
      : incomplete
        ? 'max_tokens'
        : toolCalls.length > 0
          ? 'tool_use'
          : 'end';
  const usage = result.usage ?? {};
  return {
    stop,
    text: parts.map((part) => (part.type === 'text' ? part.text : '')).join(''),
    toolCalls: stop === 'tool_use' ? toolCalls : [],
    parts:
      stop === 'tool_use'
        ? parts
        : parts.filter((part) => part.type !== 'tool_call'),
    usage: {
      inputTokens: usage.input_tokens ?? 0,
      outputTokens: usage.output_tokens ?? 0,
      cachedTokens: usage.input_tokens_details?.cached_tokens ?? 0,
    },
  };
}
