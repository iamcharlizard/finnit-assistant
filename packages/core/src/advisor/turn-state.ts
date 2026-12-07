import {
  isAdvisorBlock,
  type AdvisorBlock,
  type AdvisorFacts,
  type QuestionBlock,
} from './blocks';
import type {
  AdvisorErrorCode,
  AdvisorEvent,
  AdvisorQuota,
  AdvisorSendBody,
} from './events';
import type {
  AdvisorAnswer,
  AdvisorMessageStatus,
  ApiAdvisorMessage,
} from './request';

/**
 * A conversation on screen, as a pure reducer: the apps keep an
 * `AdvisorThread` in state, call `startSend` when the user sends, feed
 * every streamed event through `applyEvent`, and render from it.
 */

/** Errors the client shows: the API's codes plus what happens before the request. */
export type AdvisorClientErrorCode =
  | AdvisorErrorCode
  | 'offline'
  | 'unauthenticated';

export interface AdvisorThreadError {
  code: AdvisorClientErrorCode;
  period?: 'day' | 'month';
  resetAt?: string;
}

export interface AdvisorThreadMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** User messages that answered a question block. */
  answer: AdvisorAnswer | null;
  blocks: AdvisorBlock[];
  status: AdvisorMessageStatus;
  /** Sent from this screen and not yet acknowledged by `turn.start`. */
  optimistic: boolean;
  createdAt: string | null;
}

export interface AdvisorRunningTool {
  callId: string;
  name: string;
}

export type AdvisorThreadStatus = 'idle' | 'sending' | 'streaming' | 'error';

export interface AdvisorThread {
  conversationId: string | null;
  title: string | null;
  messages: AdvisorThreadMessage[];
  /** Every figure the conversation's texts cite, merged. */
  facts: AdvisorFacts;
  /** Tools running now ("Revisando tus deudas…"), oldest first. */
  tools: AdvisorRunningTool[];
  status: AdvisorThreadStatus;
  error: AdvisorThreadError | null;
  /** From the last `turn.end` (or `advisorStatus`). */
  quota: AdvisorQuota | null;
  /** The assistant message being written. */
  activeMessageId: string | null;
}

export function emptyThread(
  conversationId: string | null = null,
  title: string | null = null,
): AdvisorThread {
  return {
    conversationId,
    title,
    messages: [],
    facts: {},
    tools: [],
    status: 'idle',
    error: null,
    quota: null,
    activeMessageId: null,
  };
}

/** A turn is on its way: the composer waits. */
export function isBusy(thread: AdvisorThread): boolean {
  return thread.status === 'sending' || thread.status === 'streaming';
}

const mapMessages = (
  thread: AdvisorThread,
  fn: (m: AdvisorThreadMessage) => AdvisorThreadMessage,
): AdvisorThread => ({ ...thread, messages: thread.messages.map(fn) });

/** The question block with this id (the latest one, when asked again). */
export function findQuestion(
  thread: AdvisorThread,
  questionId: string,
): QuestionBlock | null {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const blocks = thread.messages[i]!.blocks;
    for (let j = blocks.length - 1; j >= 0; j--) {
      const block = blocks[j]!;
      if (block.kind === 'question' && block.questionId === questionId) {
        return block;
      }
    }
  }
  return null;
}

/** Marks the latest unanswered question with this id as answered. */
export function markQuestionAnswered(
  thread: AdvisorThread,
  answer: AdvisorAnswer,
): AdvisorThread {
  let done = false;
  const messages = [...thread.messages];
  for (let i = messages.length - 1; i >= 0 && !done; i--) {
    const message = messages[i]!;
    const index = findLastIndex(
      message.blocks,
      (b) =>
        b.kind === 'question' &&
        b.questionId === answer.questionId &&
        !b.answered,
    );
    if (index === -1) continue;
    const blocks = [...message.blocks];
    blocks[index] = {
      ...(blocks[index] as QuestionBlock),
      answered: answer.optionIds,
    };
    messages[i] = { ...message, blocks };
    done = true;
  }
  return done ? { ...thread, messages } : thread;
}

function findLastIndex<T>(list: readonly T[], test: (item: T) => boolean) {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i]!)) return i;
  return -1;
}

/**
 * The user sent something: an optimistic message (replaced by the real one
 * on `turn.start`); answering a question marks it answered at once.
 */
export function startSend(
  thread: AdvisorThread,
  body: AdvisorSendBody,
  { localId, now = new Date() }: { localId: string; now?: Date },
): AdvisorThread {
  const answered = body.answer
    ? markQuestionAnswered(thread, body.answer)
    : thread;
  return {
    ...answered,
    status: 'sending',
    error: null,
    tools: [],
    activeMessageId: null,
    messages: [
      ...answered.messages,
      {
        id: localId,
        role: 'user',
        text: body.text?.trim() ?? '',
        answer: body.answer ?? null,
        blocks: [],
        status: 'pending',
        optimistic: true,
        createdAt: now.toISOString(),
      },
    ],
  };
}

/** The request failed before any event (HTTP error, no connection). */
export function failSend(
  thread: AdvisorThread,
  error: AdvisorThreadError,
): AdvisorThread {
  return {
    ...mapMessages(thread, (m) =>
      m.optimistic ? { ...m, status: 'error' } : m,
    ),
    status: 'error',
    error,
    tools: [],
    activeMessageId: null,
  };
}

/** Drops failed optimistic messages (before retrying or on dismiss). */
export function clearError(thread: AdvisorThread): AdvisorThread {
  return {
    ...thread,
    status: isBusy(thread) ? thread.status : 'idle',
    error: null,
    messages: thread.messages.filter(
      (m) => !(m.optimistic && m.status === 'error'),
    ),
  };
}

/** A block changed outside the stream (an action confirmed or rejected). */
export function replaceBlock(
  thread: AdvisorThread,
  block: AdvisorBlock,
): AdvisorThread {
  return mapMessages(thread, (m) =>
    m.blocks.some((b) => b.id === block.id)
      ? { ...m, blocks: m.blocks.map((b) => (b.id === block.id ? block : b)) }
      : m,
  );
}

function updateActive(
  thread: AdvisorThread,
  fn: (m: AdvisorThreadMessage) => AdvisorThreadMessage,
): AdvisorThread {
  const id = thread.activeMessageId;
  if (!id) return thread;
  return mapMessages(thread, (m) => (m.id === id ? fn(m) : m));
}

function upsertBlock(
  blocks: AdvisorBlock[],
  block: AdvisorBlock,
): AdvisorBlock[] {
  return blocks.some((b) => b.id === block.id)
    ? blocks.map((b) => (b.id === block.id ? block : b))
    : [...blocks, block];
}

export function applyEvent(
  thread: AdvisorThread,
  event: AdvisorEvent,
): AdvisorThread {
  switch (event.type) {
    case 'turn.start': {
      const optimistic = findLastIndex(thread.messages, (m) => m.optimistic);
      const messages = [...thread.messages];
      if (optimistic !== -1) {
        messages[optimistic] = {
          ...messages[optimistic]!,
          id: event.userMessageId,
          optimistic: false,
          status: 'complete',
        };
      }
      if (!messages.some((m) => m.id === event.messageId)) {
        messages.push({
          id: event.messageId,
          role: 'assistant',
          text: '',
          answer: null,
          blocks: [],
          status: 'pending',
          optimistic: false,
          createdAt: null,
        });
      }
      return {
        ...thread,
        conversationId: event.conversationId,
        title: event.title ?? thread.title,
        messages,
        status: 'streaming',
        error: null,
        activeMessageId: event.messageId,
      };
    }
    case 'tool.start':
      return thread.tools.some((x) => x.callId === event.callId)
        ? thread
        : {
            ...thread,
            tools: [
              ...thread.tools,
              { callId: event.callId, name: event.name },
            ],
          };
    case 'tool.end':
      return {
        ...thread,
        tools: thread.tools.filter((x) => x.callId !== event.callId),
      };
    case 'facts':
      return { ...thread, facts: { ...thread.facts, ...event.facts } };
    case 'block':
    case 'action': {
      const block = event.block;
      // An action proposed again replaces its card wherever it is.
      if (
        event.type === 'action' &&
        thread.messages.some((m) => m.blocks.some((b) => b.id === block.id))
      ) {
        return replaceBlock(thread, block);
      }
      return updateActive(thread, (m) => ({
        ...m,
        blocks: upsertBlock(m.blocks, block),
      }));
    }
    case 'text.delta':
      return updateActive(thread, (m) => ({ ...m, text: m.text + event.text }));
    case 'text':
      return updateActive(thread, (m) => ({ ...m, text: event.text }));
    case 'turn.end': {
      const ended = mapMessages(thread, (m) =>
        m.id === event.messageId ? { ...m, status: event.status } : m,
      );
      // The server sends `error` before a failed `turn.end`: the thread stays
      // in error so the screen keeps the message and its Retry.
      const failed = thread.status === 'error' || event.status === 'error';
      return {
        ...ended,
        status: failed ? 'error' : 'idle',
        error: failed ? (thread.error ?? { code: 'internal' }) : ended.error,
        tools: [],
        quota: event.quota,
        activeMessageId: null,
      };
    }
    case 'error': {
      const error: AdvisorThreadError = { code: event.code };
      if (event.period) error.period = event.period;
      if (event.resetAt) error.resetAt = event.resetAt;
      const active = thread.activeMessageId;
      const messages = thread.messages
        // An empty answer bubble has nothing to show.
        .filter(
          (m) => !(m.id === active && m.text === '' && m.blocks.length === 0),
        )
        .map((m) =>
          m.id === active || m.optimistic
            ? { ...m, status: 'error' as const }
            : m,
        );
      return {
        ...thread,
        messages,
        status: 'error',
        error,
        tools: [],
        activeMessageId: null,
      };
    }
    default:
      return thread;
  }
}

export function applyEvents(
  thread: AdvisorThread,
  events: readonly AdvisorEvent[],
): AdvisorThread {
  return events.reduce(applyEvent, thread);
}

/** A stored conversation (`advisorMessages` nodes, ascending `seq`) as a thread. */
export function threadFromMessages(
  nodes: readonly ApiAdvisorMessage[],
  conversation: { id: string; title?: string | null } | null = null,
): AdvisorThread {
  let thread = emptyThread(
    conversation?.id ?? null,
    conversation?.title ?? null,
  );
  const sorted = [...nodes].sort((a, b) => a.seq - b.seq);
  for (const node of sorted) {
    const blocks = Array.isArray(node.blocks)
      ? node.blocks.filter(isAdvisorBlock)
      : [];
    const answer = validAnswer(node.answer);
    if (node.role === 'user' && answer) {
      thread = markQuestionAnswered(thread, answer);
    }
    thread = {
      ...thread,
      facts:
        node.facts && typeof node.facts === 'object'
          ? { ...thread.facts, ...node.facts }
          : thread.facts,
      messages: [
        ...thread.messages,
        {
          id: node.id,
          role: node.role,
          text: node.text ?? '',
          answer,
          blocks,
          status: node.status,
          optimistic: false,
          createdAt: node.createdAt,
        },
      ],
    };
  }
  // A message still `pending` is a turn the server is writing (sent from
  // another device): it keeps that status; reload to see it finished.
  return thread;
}

function validAnswer(value: unknown): AdvisorAnswer | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { questionId?: unknown; optionIds?: unknown };
  if (typeof v.questionId !== 'string' || !Array.isArray(v.optionIds)) {
    return null;
  }
  return {
    questionId: v.questionId,
    optionIds: v.optionIds.filter((x): x is string => typeof x === 'string'),
  };
}

/** Blocks of every message, in order (for full-screen lookups by id). */
export function blockById(
  thread: AdvisorThread,
  id: string,
): AdvisorBlock | null {
  for (const m of thread.messages) {
    const block = m.blocks.find((b) => b.id === id);
    if (block) return block;
  }
  return null;
}
