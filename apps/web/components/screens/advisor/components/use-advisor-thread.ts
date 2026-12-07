'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';

import { gql } from '@/lib/graphql/client';
import { cancelAdvisorTurn, sendAdvisorTurn } from '@/lib/advisor/stream';
import type { AdvisorPageData } from '@/lib/advisor/load';
import {
  fetchAllMessages,
  fetchConversations,
  type ConversationsPage,
} from '@finnit/core/advisor/api';
import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorQuota, AdvisorSendBody } from '@finnit/core/advisor/events';
import type { AdvisorStatus } from '@finnit/core/advisor/request';
import {
  applyEvent,
  clearError,
  emptyThread,
  failSend,
  isBusy,
  replaceBlock,
  startSend,
  threadFromMessages,
  type AdvisorThread,
} from '@finnit/core/advisor/turn-state';

export const CONVERSATIONS_PAGE = 30;

export function quotaOf(status: AdvisorStatus): AdvisorQuota {
  return {
    dailyLimit: status.dailyLimit,
    dailyLeft: status.dailyLeft,
    monthlyLimit: status.monthlyLimit,
    monthlyLeft: status.monthlyLeft,
    dailyResetAt: status.dailyResetAt,
    monthlyResetAt: status.monthlyResetAt,
  };
}

/** `?c=` follows the open conversation without a navigation (no remount). */
function replaceConversationParam(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('c', id);
  else url.searchParams.delete('c');
  window.history.replaceState(window.history.state, '', url);
}

function initialThread(data: AdvisorPageData): AdvisorThread {
  const thread = data.conversation
    ? threadFromMessages(data.messages, data.conversation)
    : emptyThread();
  return { ...thread, quota: quotaOf(data.status) };
}

/**
 * The chat's state: the open conversation (core's reducer fed by the
 * stream), the conversation list, and the actions on them. Sending streams
 * the turn through the BFF; the first `turn.start` of a new conversation
 * puts its id in the URL; the list reloads when a turn ends.
 */
export function useAdvisorThread(data: AdvisorPageData) {
  const locale = useLocale();
  const [thread, setThread] = React.useState(() => initialThread(data));
  const [conversations, setConversations] =
    React.useState<ConversationsPage>(data.conversations);
  const [opening, setOpening] = React.useState<string | null>(null);
  const threadRef = React.useRef(thread);
  React.useLayoutEffect(() => {
    threadRef.current = thread;
  });
  const abortRef = React.useRef<AbortController | null>(null);
  // The conversation of the turn being written (from `turn.start`), so Stop
  // can cancel it on the server even in a conversation just created.
  const turnConversation = React.useRef<string | null>(null);
  const lastBody = React.useRef<AdvisorSendBody | null>(null);

  // Leaving the page stops reading the answer (the server finishes it).
  React.useEffect(
    () => () => {
      abortRef.current?.abort();
      abortRef.current = null;
    },
    [],
  );

  const reloadConversations = React.useCallback(async () => {
    try {
      setConversations(
        await fetchConversations(gql, { first: CONVERSATIONS_PAGE }),
      );
    } catch {
      // The list stays as it was; it reloads after the next turn.
    }
  }, []);

  const loadMoreConversations = React.useCallback(async () => {
    if (!conversations.hasNextPage) return;
    try {
      const next = await fetchConversations(gql, {
        first: CONVERSATIONS_PAGE,
        after: conversations.endCursor,
      });
      setConversations((current) => ({
        ...next,
        conversations: [
          ...current.conversations,
          ...next.conversations.filter(
            (c) => !current.conversations.some((x) => x.id === c.id),
          ),
        ],
      }));
    } catch {
      // "Ver más" stays; trying again is the user's call.
    }
  }, [conversations]);

  const send = React.useCallback(
    async (body: AdvisorSendBody) => {
      if (isBusy(threadRef.current)) return;
      lastBody.current = body;
      const controller = new AbortController();
      abortRef.current = controller;
      turnConversation.current = threadRef.current.conversationId;
      // A send the screen left behind (new or another conversation) changes nothing.
      const stale = () => abortRef.current !== controller;
      const wasNew = !threadRef.current.conversationId;
      setThread((t) =>
        startSend(clearError(t), body, { localId: `local-${Date.now()}` }),
      );
      const result = await sendAdvisorTurn({
        conversationId: threadRef.current.conversationId,
        body,
        locale,
        signal: controller.signal,
        onEvent: (event) => {
          if (stale()) return;
          if (event.type === 'turn.start') {
            turnConversation.current = event.conversationId;
            if (wasNew) replaceConversationParam(event.conversationId);
          }
          setThread((t) => applyEvent(t, event));
        },
      });
      if (stale()) {
        void reloadConversations();
        return;
      }
      abortRef.current = null;
      turnConversation.current = null;
      if (!result.ok) {
        if (result.error.code === 'unauthenticated') {
          window.location.assign(
            `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
          );
          return;
        }
        setThread((t) =>
          result.started
            ? { ...applyEvent(t, { type: 'error', code: 'internal' }), error: result.error }
            : failSend(t, result.error),
        );
      }
      void reloadConversations();
    },
    [locale, reloadConversations],
  );

  // Aborting only stops reading: the API keeps writing until it's cancelled.
  const stop = React.useCallback(() => {
    const id = turnConversation.current ?? threadRef.current.conversationId;
    abortRef.current?.abort();
    if (id) void cancelAdvisorTurn(id);
  }, []);

  /** Stops the running turn and forgets it (the screen shows another thread). */
  const leaveTurn = React.useCallback(() => {
    if (!abortRef.current) return;
    stop();
    abortRef.current = null;
    turnConversation.current = null;
    setThread((t) =>
      isBusy(t) ? { ...t, status: 'idle', tools: [], activeMessageId: null } : t,
    );
  }, [stop]);

  const retry = React.useCallback(() => {
    const body = lastBody.current;
    if (!body) return;
    setThread((t) => clearError(t));
    void send(body);
  }, [send]);

  const dismissError = React.useCallback(
    () => setThread((t) => clearError(t)),
    [],
  );

  const updateBlock = React.useCallback(
    (block: AdvisorBlock) => setThread((t) => replaceBlock(t, block)),
    [],
  );

  const newConversation = React.useCallback(() => {
    leaveTurn();
    setThread((t) => ({ ...emptyThread(), quota: t.quota }));
    replaceConversationParam(null);
  }, [leaveTurn]);

  const openConversation = React.useCallback(
    async (id: string) => {
      if (id === threadRef.current.conversationId) return;
      leaveTurn();
      setOpening(id);
      try {
        const messages = await fetchAllMessages(gql, id);
        const title =
          conversations.conversations.find((c) => c.id === id)?.title ?? null;
        setThread((t) => ({
          ...threadFromMessages(messages, { id, title }),
          quota: t.quota,
        }));
        replaceConversationParam(id);
      } catch {
        setThread((t) => ({ ...t, status: 'error', error: { code: 'not_found' } }));
      } finally {
        setOpening(null);
      }
    },
    [conversations, leaveTurn],
  );

  /** After a rename or delete in the list. */
  const onConversationsChanged = React.useCallback(
    (change: { renamed?: { id: string; title: string }; deleted?: string | 'all' }) => {
      if (change.renamed) {
        const { id, title } = change.renamed;
        setConversations((c) => ({
          ...c,
          conversations: c.conversations.map((x) =>
            x.id === id ? { ...x, title } : x,
          ),
        }));
        if (threadRef.current.conversationId === id) {
          setThread((t) => ({ ...t, title }));
        }
      }
      if (change.deleted) {
        const all = change.deleted === 'all';
        setConversations((c) =>
          all
            ? { conversations: [], endCursor: null, hasNextPage: false, totalCount: 0 }
            : {
                ...c,
                totalCount: Math.max(0, c.totalCount - 1),
                conversations: c.conversations.filter((x) => x.id !== change.deleted),
              },
        );
        if (all || threadRef.current.conversationId === change.deleted) {
          newConversation();
        }
      }
    },
    [newConversation],
  );

  return {
    thread,
    conversations,
    opening,
    send,
    stop,
    retry,
    dismissError,
    updateBlock,
    newConversation,
    openConversation,
    loadMoreConversations,
    onConversationsChanged,
  };
}

export type AdvisorThreadApi = ReturnType<typeof useAdvisorThread>;
