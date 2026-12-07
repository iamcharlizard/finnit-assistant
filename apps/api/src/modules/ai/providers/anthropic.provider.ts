import Anthropic from '@anthropic-ai/sdk';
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
  resultText,
} from './ai-provider';

/**
 * Anthropic Messages API: PDF as a `document` block (or plain text blocks),
 * answer through a forced tool call.
 */
export class AnthropicProvider implements AiProviderClient {
  readonly provider = AiProvider.anthropic;
  readonly apiKeyEnv = 'ANTHROPIC_API_KEY';
  private readonly client?: Anthropic;

  constructor(
    apiKey = process.env.ANTHROPIC_API_KEY,
    client?: Anthropic,
    // Keys that aren't scoped to a workspace must name one on every request.
    workspaceId = process.env.ANTHROPIC_WORKSPACE_ID?.trim(),
  ) {
    this.client =
      client ??
      (apiKey
        ? new Anthropic({
            apiKey,
            ...(workspaceId && {
              defaultHeaders: { 'anthropic-workspace-id': workspaceId },
            }),
          })
        : undefined);
  }

  get isConfigured(): boolean {
    return Boolean(this.client);
  }

  async extractFromPdf(request: PdfExtractionRequest): Promise<unknown> {
    return this.call(request, 16000, [
      {
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: request.pdf.toString('base64'),
        },
      },
      { type: 'text', text: request.prompt },
    ]);
  }

  async extractFromText(request: TextExtractionRequest): Promise<unknown> {
    return this.call(
      request,
      4096,
      [
        { type: 'text', text: request.prompt },
        { type: 'text', text: request.text },
      ],
      request.timeoutMs,
    );
  }

  async converse(request: ConverseRequest): Promise<ConverseResult> {
    if (!this.client) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }
    const params: Anthropic.Messages.MessageCreateParamsNonStreaming = {
      model: request.modelId,
      max_tokens: request.maxTokens,
      // Tools render before the system prompt, so this caches both.
      system: [
        {
          type: 'text',
          text: request.system,
          cache_control: { type: 'ephemeral' },
        },
      ],
      ...(request.tools.length > 0 && {
        tools: request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.parameters as Anthropic.Messages.Tool.InputSchema,
        })),
      }),
      messages: toAnthropicMessages(request.messages, request.modelId),
    };
    const options = {
      signal: callSignal(request),
      timeout: request.timeoutMs,
      maxRetries: 0,
    };

    let message: Anthropic.Messages.Message;
    try {
      if (request.onTextDelta) {
        const onTextDelta = request.onTextDelta;
        const stream = this.client.messages.stream(params, options);
        stream.on('text', (delta) => onTextDelta(delta));
        message = await stream.finalMessage();
      } else {
        message = await this.client.messages.create(params, options);
      }
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }
    return fromAnthropicMessage(
      message,
      request.modelId,
      request.newCallId ?? callIdSequence(request.messages),
    );
  }

  private async call(
    request: { modelId: string; schema: JsonSchema; schemaName: string },
    maxTokens: number,
    content: Anthropic.Messages.ContentBlockParam[],
    timeoutMs?: number,
  ): Promise<unknown> {
    if (!this.client) {
      throw new AiProviderError(this.provider, `${this.apiKeyEnv} is not set`);
    }

    let response: Anthropic.Messages.Message;
    try {
      response = await this.client.messages.create(
        {
          model: request.modelId,
          max_tokens: maxTokens,
          tools: [
            {
              name: request.schemaName,
              description: 'Records the extracted data.',
              input_schema:
                request.schema as Anthropic.Messages.Tool.InputSchema,
            },
          ],
          tool_choice: { type: 'tool', name: request.schemaName },
          messages: [{ role: 'user', content }],
        },
        timeoutMs ? { timeout: timeoutMs, maxRetries: 0 } : undefined,
      );
    } catch (error) {
      throw new AiProviderError(this.provider, (error as Error).message);
    }

    if (response.stop_reason === 'max_tokens') {
      throw new AiProviderError(this.provider, 'the answer was cut off');
    }
    const toolUse = response.content.find(
      (block): block is Anthropic.Messages.ToolUseBlock =>
        block.type === 'tool_use' && block.name === request.schemaName,
    );
    if (!toolUse) {
      throw new AiProviderError(this.provider, 'the answer has no data');
    }
    return toolUse.input;
  }
}

/** Neutral history → Anthropic messages (tool results go in user turns). */
export function toAnthropicMessages(
  turns: ChatTurn[],
  modelId: string,
): Anthropic.Messages.MessageParam[] {
  const calls = callsById(turns);
  // Replays the provider's own id for calls Anthropic made, ours otherwise.
  const wireId = (id: string) => {
    const origin = calls.get(id)?.origin;
    return origin?.provider === AiProvider.anthropic && origin.callId
      ? origin.callId
      : id;
  };
  return turns
    .map((turn): Anthropic.Messages.MessageParam => {
      if (turn.role === 'user') {
        return {
          role: 'user',
          content: turn.parts.map(
            (part): Anthropic.Messages.ContentBlockParam =>
              part.type === 'text'
                ? { type: 'text', text: part.text }
                : {
                    type: 'tool_result',
                    tool_use_id: wireId(part.callId),
                    content: resultText(part),
                    ...(part.isError && { is_error: true }),
                  },
          ),
        };
      }
      const content: Anthropic.Messages.ContentBlockParam[] = [];
      for (const part of turn.parts) {
        if (part.type === 'text') {
          if (part.text) content.push({ type: 'text', text: part.text });
        } else if (part.type === 'tool_call') {
          content.push({
            type: 'tool_use',
            id: wireId(part.id),
            name: part.name,
            input: part.input,
          });
        } else if (
          part.provider === AiProvider.anthropic &&
          part.modelId === modelId
        ) {
          content.push(part.data as Anthropic.Messages.ContentBlockParam);
        }
      }
      return { role: 'assistant', content };
    })
    .filter((message) => message.content.length > 0);
}

const STOPS: Partial<Record<Anthropic.Messages.StopReason, ConverseStop>> = {
  tool_use: 'tool_use',
  max_tokens: 'max_tokens',
  model_context_window_exceeded: 'max_tokens',
  refusal: 'refused',
};

/** Anthropic message → neutral result, with server ids for new calls. */
export function fromAnthropicMessage(
  message: Anthropic.Messages.Message,
  modelId: string,
  newCallId: () => string,
): ConverseResult {
  const parts: AssistantPart[] = [];
  const toolCalls: ToolCallPart[] = [];
  for (const block of message.content) {
    if (block.type === 'text') {
      parts.push({ type: 'text', text: block.text });
    } else if (block.type === 'tool_use') {
      const call: ToolCallPart = {
        type: 'tool_call',
        id: newCallId(),
        name: block.name,
        input:
          block.input && typeof block.input === 'object'
            ? (block.input as Record<string, unknown>)
            : {},
        origin: { provider: AiProvider.anthropic, modelId, callId: block.id },
      };
      parts.push(call);
      toolCalls.push(call);
    } else if (
      block.type === 'thinking' ||
      block.type === 'redacted_thinking'
    ) {
      parts.push({
        type: 'reasoning',
        provider: AiProvider.anthropic,
        modelId,
        data: block,
      });
    }
  }
  const mapped = message.stop_reason ? STOPS[message.stop_reason] : undefined;
  const stop: ConverseStop =
    mapped ?? (toolCalls.length > 0 ? 'tool_use' : 'end');
  const usage = message.usage;
  const cached = usage.cache_read_input_tokens ?? 0;
  return {
    stop,
    text: parts.map((part) => (part.type === 'text' ? part.text : '')).join(''),
    toolCalls: stop === 'tool_use' ? toolCalls : [],
    // A call cut off by max_tokens or a refusal never runs: keep it out.
    parts:
      stop === 'tool_use'
        ? parts
        : parts.filter((part) => part.type !== 'tool_call'),
    usage: {
      inputTokens:
        usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + cached,
      outputTokens: usage.output_tokens,
      cachedTokens: cached,
    },
  };
}
