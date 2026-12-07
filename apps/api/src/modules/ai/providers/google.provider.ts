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
  describeHttpError,
  parseJson,
  parseToolInput,
} from './ai-provider';
import { parseSseJson, readSse } from './sse';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 180_000;

interface GeminiPart {
  text?: string;
  /** A thought summary, not part of the answer. */
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name?: string; args?: Record<string, unknown> };
}

interface GenerateContentResult {
  candidates?: {
    finishReason?: string;
    content?: { parts?: GeminiPart[] };
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
}

/** JSON Schema keys Gemini's OpenAPI subset rejects. */
const UNSUPPORTED_KEYS = new Set([
  'additionalProperties',
  '$schema',
  '$id',
  '$ref',
  '$defs',
  'definitions',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  'const',
  'examples',
  'patternProperties',
]);
/** `format` values Gemini accepts (strings, numbers, integers). */
const SUPPORTED_FORMATS = new Set([
  'enum',
  'date-time',
  'float',
  'double',
  'int32',
  'int64',
]);

/**
 * Gemini's responseSchema / function parameters are an OpenAPI subset: drop
 * the JSON Schema keys it rejects (`additionalProperties`, unions, `const`,
 * `$ref`, unsupported `format`). Property names are kept as they are.
 */
export function toGeminiSchema(schema: JsonSchema): JsonSchema {
  const convert = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(convert);
    if (!value || typeof value !== 'object') return value;
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (UNSUPPORTED_KEYS.has(key)) continue;
      if (
        key === 'format' &&
        !(typeof inner === 'string' && SUPPORTED_FORMATS.has(inner))
      ) {
        continue;
      }
      if (key === 'properties' && inner && typeof inner === 'object') {
        out[key] = Object.fromEntries(
          Object.entries(inner as Record<string, unknown>).map(
            ([name, property]) => [name, convert(property)],
          ),
        );
      } else if (key === 'items') {
        out[key] = convert(inner);
      } else {
        out[key] = inner;
      }
    }
    return out;
  };
  return convert(schema) as JsonSchema;
}

/**
 * Gemini generateContent: PDF as `inline_data` (or plain text parts), answer
 * in JSON mode with a schema.
 */
export class GoogleProvider implements AiProviderClient {
  readonly provider = AiProvider.google;
  readonly apiKeyEnv = 'GEMINI_API_KEY';

  constructor(
    private readonly apiKey = process.env.GEMINI_API_KEY,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async extractFromPdf(request: PdfExtractionRequest): Promise<unknown> {
    return this.call(request, [
      {
        inline_data: {
          mime_type: 'application/pdf',
          data: request.pdf.toString('base64'),
        },
      },
      { text: request.prompt },
    ]);
  }

  async extractFromText(request: TextExtractionRequest): Promise<unknown> {
    return this.call(
      request,
      [{ text: request.prompt }, { text: request.text }],
      request.timeoutMs,
    );
  }

  async converse(request: ConverseRequest): Promise<ConverseResult> {
    if (!this.apiKey) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }
    const stream = Boolean(request.onTextDelta);
    const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    let response: Response;
    try {
      response = await this.fetchFn(
        `${BASE_URL}/${encodeURIComponent(request.modelId)}:${method}`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          signal: callSignal(request),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: request.system }] },
            contents: toGeminiContents(request.messages, request.modelId),
            ...(request.tools.length > 0 && {
              tools: [
                {
                  functionDeclarations: request.tools.map((tool) => ({
                    name: tool.name,
                    description: tool.description,
                    parameters: toGeminiSchema(tool.parameters),
                  })),
                },
              ],
            }),
            generationConfig: { maxOutputTokens: request.maxTokens },
          }),
        },
      );
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    if (!response.ok) {
      throw new AiProviderError(
        this.provider,
        await describeHttpError(response),
      );
    }

    let result: GenerateContentResult;
    try {
      result = stream
        ? await this.readStream(response, request.onTextDelta!)
        : ((await response.json()) as GenerateContentResult);
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    return fromGeminiResult(
      result,
      request.modelId,
      request.newCallId ?? callIdSequence(request.messages),
    );
  }

  /** Reports text deltas; returns the chunks merged into one result. */
  private async readStream(
    response: Response,
    onTextDelta: (text: string) => void,
  ): Promise<GenerateContentResult> {
    if (!response.body) {
      throw new AiProviderError(this.provider, 'the stream has no body');
    }
    const parts: GeminiPart[] = [];
    const merged: GenerateContentResult = {};
    let finishReason: string | undefined;
    for await (const data of readSse(response.body)) {
      const chunk = parseSseJson<GenerateContentResult>(data);
      if (!chunk) continue;
      if (chunk.promptFeedback) merged.promptFeedback = chunk.promptFeedback;
      if (chunk.usageMetadata) merged.usageMetadata = chunk.usageMetadata;
      const candidate = chunk.candidates?.[0];
      if (candidate?.finishReason) finishReason = candidate.finishReason;
      for (const part of candidate?.content?.parts ?? []) {
        if (part.text && !part.thought) onTextDelta(part.text);
        const last = parts[parts.length - 1];
        // Text arrives in pieces: join consecutive answer text.
        if (
          part.text !== undefined &&
          !part.thought &&
          !part.functionCall &&
          last?.text !== undefined &&
          !last.thought &&
          !last.functionCall
        ) {
          parts[parts.length - 1] = {
            ...last,
            text: last.text + part.text,
            ...(part.thoughtSignature && {
              thoughtSignature: part.thoughtSignature,
            }),
          };
        } else {
          parts.push(part);
        }
      }
    }
    merged.candidates = [{ finishReason, content: { parts } }];
    return merged;
  }

  private async call(
    request: { modelId: string; schema: JsonSchema; schemaName: string },
    parts: Record<string, unknown>[],
    timeoutMs = TIMEOUT_MS,
  ): Promise<unknown> {
    if (!this.apiKey) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }

    let response: Response;
    try {
      // The key goes in a header, not the query string, so it never shows up
      // in URLs or error messages.
      response = await this.fetchFn(
        `${BASE_URL}/${encodeURIComponent(request.modelId)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: toGeminiSchema(request.schema),
            },
          }),
        },
      );
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    if (!response.ok) {
      throw new AiProviderError(
        this.provider,
        await describeHttpError(response),
      );
    }

    const result = (await response.json()) as GenerateContentResult;
    if (result.promptFeedback?.blockReason) {
      throw new AiProviderError(
        this.provider,
        `blocked (${result.promptFeedback.blockReason})`,
      );
    }
    const candidate = result.candidates?.[0];
    if (candidate?.finishReason === 'MAX_TOKENS') {
      throw new AiProviderError(this.provider, 'the answer was cut off');
    }
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('');
    if (!text) {
      throw new AiProviderError(this.provider, 'the answer has no data');
    }
    return parseJson(this.provider, text);
  }
}

/** Accepted by Gemini 3 in place of a signature it didn't produce. */
const SKIP_SIGNATURE = 'skip_thought_signature_validator';

/** Neutral history → Gemini `contents` (roles `user` and `model`). */
export function toGeminiContents(
  turns: ChatTurn[],
  modelId: string,
): Record<string, unknown>[] {
  const needsSignature = modelId.startsWith('gemini-3');
  return turns
    .map((turn) => {
      if (turn.role === 'user') {
        return {
          role: 'user',
          parts: turn.parts
            .filter((part) => part.type !== 'text' || part.text)
            .map((part) =>
              part.type === 'text'
                ? { text: part.text }
                : {
                    functionResponse: {
                      name: part.name,
                      response: part.isError
                        ? { error: part.content ?? null }
                        : { output: part.content ?? null },
                    },
                  },
            ),
        };
      }
      const parts: Record<string, unknown>[] = [];
      for (const part of turn.parts) {
        if (part.type === 'text') {
          if (part.text) parts.push({ text: part.text });
        } else if (part.type === 'tool_call') {
          const origin = part.origin;
          const own =
            origin?.provider === AiProvider.google &&
            origin.modelId === modelId &&
            origin.signature;
          const signature =
            own || (needsSignature ? SKIP_SIGNATURE : undefined);
          parts.push({
            functionCall: { name: part.name, args: part.input },
            ...(signature && { thoughtSignature: signature }),
          });
        }
        // Reasoning parts belong to other providers: dropped.
      }
      return { role: 'model', parts };
    })
    .filter((content) => content.parts.length > 0);
}

const REFUSALS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
]);

/** Gemini result → neutral result; Gemini has no call ids, we make them. */
export function fromGeminiResult(
  result: GenerateContentResult,
  modelId: string,
  newCallId: () => string,
): ConverseResult {
  const candidate = result.candidates?.[0];
  const finish = candidate?.finishReason;
  if (finish === 'MALFORMED_FUNCTION_CALL') {
    throw new AiProviderError(AiProvider.google, 'malformed function call');
  }
  const parts: AssistantPart[] = [];
  const toolCalls: ToolCallPart[] = [];
  for (const part of candidate?.content?.parts ?? []) {
    if (part.thought) continue;
    if (part.functionCall?.name) {
      const call: ToolCallPart = {
        type: 'tool_call',
        id: newCallId(),
        name: part.functionCall.name,
        input: parseToolInput(AiProvider.google, part.functionCall.args ?? {}),
        origin: {
          provider: AiProvider.google,
          modelId,
          ...(part.thoughtSignature && { signature: part.thoughtSignature }),
        },
      };
      parts.push(call);
      toolCalls.push(call);
    } else if (part.text) {
      parts.push({ type: 'text', text: part.text });
    }
  }
  const stop: ConverseStop =
    result.promptFeedback?.blockReason || (finish && REFUSALS.has(finish))
      ? 'refused'
      : finish === 'MAX_TOKENS'
        ? 'max_tokens'
        : toolCalls.length > 0
          ? 'tool_use'
          : 'end';
  const usage = result.usageMetadata ?? {};
  return {
    stop,
    text: parts.map((part) => (part.type === 'text' ? part.text : '')).join(''),
    toolCalls: stop === 'tool_use' ? toolCalls : [],
    parts:
      stop === 'tool_use'
        ? parts
        : parts.filter((part) => part.type !== 'tool_call'),
    usage: {
      inputTokens: usage.promptTokenCount ?? 0,
      outputTokens:
        (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
      cachedTokens: usage.cachedContentTokenCount ?? 0,
    },
  };
}
