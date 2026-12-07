/**
 * The conversation as the model sees it, rebuilt from stored messages:
 * the last HISTORY_MESSAGES messages, each assistant message's stored
 * model-facing turns (tool calls and results verbatim, reasoning included),
 * tool results older than the previous turn replaced by a short note, and
 * answers to question blocks as a user text.
 */
import type {
  AssistantPart,
  ChatTurn,
  UserPart,
} from '../ai/providers/ai-provider';

export const HISTORY_MESSAGES = 20;
export const OMITTED_RESULT = {
  omitted: true,
  note: 'call the tool again if needed',
} as const;

export interface StoredMessage {
  role: 'user' | 'assistant';
  text: string | null;
  answer: unknown;
  parts: unknown;
}

/** What the model reads for a question answered with chips. */
export function answerText(answer: unknown): string | null {
  if (!answer || typeof answer !== 'object') return null;
  const a = answer as { questionId?: unknown; optionIds?: unknown };
  if (typeof a.questionId !== 'string' || !Array.isArray(a.optionIds))
    return null;
  return `Answer to ${a.questionId}: ${a.optionIds.map(String).join(', ')}`;
}

/** A user message as a model turn. */
export function userTurn(
  message: Pick<StoredMessage, 'text' | 'answer'>,
): ChatTurn | null {
  const text = message.text?.trim() || answerText(message.answer);
  return text ? { role: 'user', parts: [{ type: 'text', text }] } : null;
}

function storedTurns(parts: unknown): ChatTurn[] {
  if (!Array.isArray(parts)) return [];
  return parts.filter(
    (t): t is ChatTurn =>
      !!t &&
      typeof t === 'object' &&
      ((t as ChatTurn).role === 'user' ||
        (t as ChatTurn).role === 'assistant') &&
      Array.isArray((t as ChatTurn).parts),
  );
}

function omitResults(turns: ChatTurn[]): ChatTurn[] {
  return turns.map((turn) =>
    turn.role === 'user'
      ? {
          role: 'user',
          parts: turn.parts.map(
            (p): UserPart =>
              p.type === 'tool_result' ? { ...p, content: OMITTED_RESULT } : p,
          ),
        }
      : turn,
  );
}

/** Tool calls the history never answered (a cancelled round) are dropped. */
function dropDanglingCalls(turns: ChatTurn[]): ChatTurn[] {
  const answered = new Set<string>();
  for (const t of turns) {
    if (t.role === 'user') {
      for (const p of t.parts)
        if (p.type === 'tool_result') answered.add(p.callId);
    }
  }
  const out: ChatTurn[] = [];
  for (const t of turns) {
    if (t.role === 'assistant') {
      const parts = t.parts.filter(
        (p: AssistantPart) => p.type !== 'tool_call' || answered.has(p.id),
      );
      if (parts.some((p) => p.type !== 'reasoning'))
        out.push({ role: 'assistant', parts });
    } else {
      out.push(t);
    }
  }
  return out;
}

/** Joins consecutive turns of the same role (providers want them alternating). */
export function mergeTurns(turns: ChatTurn[]): ChatTurn[] {
  const out: ChatTurn[] = [];
  for (const t of turns) {
    const last = out[out.length - 1];
    if (last && last.role === t.role) {
      if (last.role === 'user' && t.role === 'user') {
        out[out.length - 1] = {
          role: 'user',
          parts: [...last.parts, ...t.parts],
        };
      } else if (last.role === 'assistant' && t.role === 'assistant') {
        out[out.length - 1] = {
          role: 'assistant',
          parts: [...last.parts, ...t.parts],
        };
      }
    } else {
      out.push(t);
    }
  }
  return out;
}

/** The history before the new user message (oldest first). */
export function buildHistory(messages: StoredMessage[]): ChatTurn[] {
  let recent = messages.slice(-HISTORY_MESSAGES);
  const firstUser = recent.findIndex((m) => m.role === 'user');
  recent = firstUser === -1 ? [] : recent.slice(firstUser);
  const lastAssistant = recent.map((m) => m.role).lastIndexOf('assistant');
  const turns: ChatTurn[] = [];
  recent.forEach((m, i) => {
    if (m.role === 'user') {
      const turn = userTurn(m);
      if (turn) turns.push(turn);
      return;
    }
    let stored = storedTurns(m.parts);
    if (stored.length === 0 && m.text) {
      stored = [{ role: 'assistant', parts: [{ type: 'text', text: m.text }] }];
    }
    turns.push(...(i === lastAssistant ? stored : omitResults(stored)));
  });
  return mergeTurns(dropDanglingCalls(turns));
}
