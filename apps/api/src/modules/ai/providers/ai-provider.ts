import { AiProvider } from '@finnit/database';

/** A JSON Schema object (the subset every provider accepts). */
export type JsonSchema = Record<string, unknown>;

export interface PdfExtractionRequest {
  modelId: string;
  pdf: Buffer;
  /** Instructions sent with the document. */
  prompt: string;
  /** Shape of the answer; providers enforce it with tool calls or JSON mode. */
  schema: JsonSchema;
  /** Short identifier of the schema (tool / format name). */
  schemaName: string;
}

export interface TextExtractionRequest {
  modelId: string;
  /** Instructions for the model. */
  prompt: string;
  /** The input to work on (sent as its own text block, after the prompt). */
  text: string;
  /** Shape of the answer; providers enforce it with tool calls or JSON mode. */
  schema: JsonSchema;
  /** Short identifier of the schema (tool / format name). */
  schemaName: string;
  /** Per-call timeout; providers keep their own default otherwise. */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Multi-turn tool calling (provider-neutral)
// ---------------------------------------------------------------------------

/**
 * A tool the model may call. `parameters` is a flat JSON Schema: object,
 * enum, number, integer, string, boolean, array; no unions (`oneOf`,
 * `anyOf`), `const` or `$ref` (Gemini rejects them).
 */
export interface ToolDef {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface TextPart {
  type: 'text';
  text: string;
}

/**
 * Where a tool call came from. Adapters replay the provider's own id and
 * signature only to that provider (and model); anyone else sees `id`.
 */
export interface ToolCallOrigin {
  provider: AiProvider;
  modelId: string;
  /** The provider's id for the call (Anthropic `toolu_…`, OpenAI `call_…`). */
  callId?: string;
  /** Gemini's `thoughtSignature` of the functionCall part. */
  signature?: string;
}

export interface ToolCallPart {
  type: 'tool_call';
  /** Server-side id (`tc_<n>`); tool results answer it with `callId`. */
  id: string;
  name: string;
  input: Record<string, unknown>;
  /** Set by the adapter that produced the call; keep it with the part. */
  origin?: ToolCallOrigin;
}

export interface ToolResultPart {
  type: 'tool_result';
  /** The `id` of the ToolCallPart this answers. */
  callId: string;
  name: string;
  /** Any JSON value. */
  content: unknown;
  isError?: boolean;
}

/**
 * The model's reasoning as its provider returned it (Anthropic thinking
 * blocks). Opaque: store it with the turn and send it back unchanged; the
 * adapter replays it only to the same provider and model and drops it
 * otherwise. Anthropic needs it before tool calls when thinking is on.
 */
export interface ReasoningPart {
  type: 'reasoning';
  provider: AiProvider;
  modelId: string;
  data: unknown;
}

export type UserPart = TextPart | ToolResultPart;
export type AssistantPart = TextPart | ToolCallPart | ReasoningPart;

export type ChatTurn =
  | { role: 'user'; parts: UserPart[] }
  | { role: 'assistant'; parts: AssistantPart[] };

export interface ConverseRequest {
  modelId: string;
  system: string;
  messages: ChatTurn[];
  tools: ToolDef[];
  maxTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
  /** When given, the answer is streamed and each text delta reported. */
  onTextDelta?: (text: string) => void;
  /**
   * Makes the server id of a new tool call. Default: `tc_<n>` after the
   * highest `tc_<n>` in `messages`.
   */
  newCallId?: () => string;
}

export type ConverseStop = 'end' | 'tool_use' | 'max_tokens' | 'refused';

export interface ConverseUsage {
  /** Every input token, cached ones included. */
  inputTokens: number;
  /** Output tokens, reasoning included. */
  outputTokens: number;
  /** Input tokens served from the provider's cache. */
  cachedTokens: number;
}

export interface ConverseResult {
  stop: ConverseStop;
  /** The answer's text (all text parts joined). */
  text: string;
  toolCalls: ToolCallPart[];
  /**
   * The assistant turn as the model produced it, in order (reasoning, text,
   * tool calls): append `{ role: 'assistant', parts }` to the history.
   */
  parts: AssistantPart[];
  usage: ConverseUsage;
}

/** Default `newCallId`: `tc_<n>` after the highest one already used. */
export function callIdSequence(messages: ChatTurn[]): () => string {
  let last = 0;
  for (const turn of messages) {
    for (const part of turn.parts) {
      const id =
        part.type === 'tool_call'
          ? part.id
          : part.type === 'tool_result'
            ? part.callId
            : undefined;
      const n = id ? /^tc_(\d+)$/.exec(id)?.[1] : undefined;
      if (n) last = Math.max(last, Number(n));
    }
  }
  return () => `tc_${++last}`;
}

/** The caller's abort signal combined with the per-call timeout. */
export function callSignal(request: {
  signal?: AbortSignal;
  timeoutMs: number;
}): AbortSignal {
  const timeout = AbortSignal.timeout(request.timeoutMs);
  return request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
}

/** Tool calls of the history by server id (to map results to their call). */
export function callsById(messages: ChatTurn[]): Map<string, ToolCallPart> {
  const calls = new Map<string, ToolCallPart>();
  for (const turn of messages) {
    for (const part of turn.parts) {
      if (part.type === 'tool_call') calls.set(part.id, part);
    }
  }
  return calls;
}

/** A tool result as text, for providers that take a string. */
export function resultText(part: ToolResultPart): string {
  return JSON.stringify(part.content ?? null);
}

/** Parses a tool call's JSON arguments; anything but an object becomes {}. */
export function parseToolInput(
  provider: AiProvider,
  raw: unknown,
): Record<string, unknown> {
  let value = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return {};
    try {
      value = JSON.parse(raw);
    } catch {
      throw new AiProviderError(provider, 'a tool call has invalid JSON');
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** One AI provider. Keys come from env vars; without a key it is not configured. */
export interface AiProviderClient {
  readonly provider: AiProvider;
  /** Name of the env var holding the API key, for error messages and docs. */
  readonly apiKeyEnv: string;
  readonly isConfigured: boolean;
  /** Returns the parsed JSON answer. It is untrusted: validate it. */
  extractFromPdf(request: PdfExtractionRequest): Promise<unknown>;
  /** Same as extractFromPdf, for plain text input. */
  extractFromText(request: TextExtractionRequest): Promise<unknown>;
  /**
   * One model call of a tool-calling conversation. Streams when
   * `onTextDelta` is given. Failures throw AiProviderError.
   */
  converse(request: ConverseRequest): Promise<ConverseResult>;
}

/** A provider call failed; the message never contains the API key. */
export class AiProviderError extends Error {
  constructor(
    readonly provider: AiProvider,
    message: string,
  ) {
    super(`${provider}: ${message}`);
  }
}

/** Reads the provider's error message from a failed HTTP response. */
export async function describeHttpError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string } | string;
    };
    const message =
      typeof body.error === 'string' ? body.error : body.error?.message;
    return `HTTP ${response.status}${message ? `: ${message}` : ''}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

export function parseJson(provider: AiProvider, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new AiProviderError(provider, 'the answer is not valid JSON');
  }
}
