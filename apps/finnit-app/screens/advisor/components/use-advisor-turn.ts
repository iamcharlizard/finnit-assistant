import * as React from 'react';

import { fetchAllMessages } from '@finnit/core/advisor/api';
import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorErrorCode, AdvisorQuota, AdvisorSendBody } from '@finnit/core/advisor/events';
import { advisorGraphqlError } from '@finnit/core/advisor/stream-request';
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
  type AdvisorThreadError,
} from '@finnit/core/advisor/turn-state';
import { GraphqlRequestError } from '@finnit/core/graphql/request';

import { AdvisorTurnError, cancelAdvisorTurn, streamAdvisorTurn } from '@/lib/advisor/stream';
import { useGql } from '@/lib/graphql/runner';
import { useLocale } from '@/lib/i18n/i18n-provider';
import { useSyncState } from '@/lib/offline/use-sync-state';

const STREAM_CODES: readonly AdvisorErrorCode[] = [
  'quota_exceeded',
  'feature_disabled',
  'consent_required',
  'ai_unavailable',
  'busy',
  'timeout',
  'cancelled',
  'invalid_request',
  'not_found',
  'internal',
];

let localIds = 0;

/**
 * One conversation on screen: loads its messages, sends (streaming the
 * answer through core's turn reducer), stops, and takes block changes
 * (an action confirmed). `conversationId` null is a new chat; the id the
 * API gives it arrives with the first answer (`onConversation`).
 */
export function useAdvisorTurn({
  conversationId,
  quota,
  onConversation,
}: {
  conversationId: string | null;
  /** From `advisorStatus`, until a turn reports a newer one. */
  quota: AdvisorQuota | null;
  onConversation?: (id: string) => void;
}) {
  const run = useGql();
  const { locale } = useLocale();
  const { online } = useSyncState();
  const [thread, setThread] = React.useState<AdvisorThread>(() => emptyThread(conversationId));
  const [loading, setLoading] = React.useState(Boolean(conversationId));
  const [loadError, setLoadError] = React.useState<AdvisorThreadError | null>(null);
  const controller = React.useRef<AbortController | null>(null);
  // The conversation of the turn being written (from `turn.start`), so Stop
  // can cancel it on the server even in a chat that just got its id.
  const turnConversation = React.useRef<string | null>(null);
  const current = React.useRef(thread);
  React.useLayoutEffect(() => {
    current.current = thread;
  }, [thread]);
  // The id this hook already shows (a new chat that got its id keeps its messages).
  const shown = React.useRef<string | null>(conversationId);

  const load = React.useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const messages = await fetchAllMessages(run, conversationId);
      setThread(threadFromMessages(messages, { id: conversationId }));
    } catch (error) {
      setLoadError(advisorGraphqlError(error instanceof GraphqlRequestError ? error.code : undefined));
    } finally {
      setLoading(false);
    }
  }, [conversationId, run]);

  React.useEffect(() => {
    if (conversationId && shown.current === conversationId && current.current.messages.length > 0) return;
    shown.current = conversationId;
    void load();
  }, [conversationId, load]);

  // Leaving the screen stops reading the answer (the server finishes it).
  React.useEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
    },
    [],
  );

  const send = React.useCallback(
    async (body: AdvisorSendBody) => {
      if (isBusy(current.current)) return;
      const localId = `local-${++localIds}`;
      setThread((t) => startSend(clearError(t), body, { localId }));
      if (!online) {
        setThread((t) => failSend(t, { code: 'offline' }));
        return;
      }
      const abort = new AbortController();
      controller.current = abort;
      turnConversation.current = current.current.conversationId;
      // A send this hook no longer follows (the screen left) changes nothing.
      const stale = () => controller.current !== abort;
      let started = false;
      try {
        await streamAdvisorTurn({
          conversationId: current.current.conversationId,
          body,
          locale,
          signal: abort.signal,
          onEvent: (event) => {
            if (stale()) return;
            if (event.type === 'turn.start') {
              turnConversation.current = event.conversationId;
              started = true;
              shown.current = event.conversationId;
              if (event.conversationId !== conversationId) onConversation?.(event.conversationId);
            }
            setThread((t) => applyEvent(t, event));
          },
        });
      } catch (error) {
        if (stale()) return;
        // The API has the message but the answer was lost before it started:
        // show what the server saved instead of sending it again.
        if (error instanceof AdvisorTurnError && error.reload && !started) {
          const id = current.current.conversationId;
          if (id) {
            try {
              const messages = await fetchAllMessages(run, id);
              if (!stale()) setThread(threadFromMessages(messages, { id }));
              return;
            } catch {
              // Falls through to the error below.
            }
          }
        }
        if (stale()) return;
        const failure: AdvisorThreadError =
          error instanceof AdvisorTurnError ? error.error : { code: 'internal' };
        if (!started) {
          setThread((t) => failSend(t, failure));
        } else {
          const code = (STREAM_CODES as readonly string[]).includes(failure.code)
            ? (failure.code as AdvisorErrorCode)
            : 'internal';
          setThread((t) => applyEvent(t, { type: 'error', code }));
        }
      } finally {
        if (!stale()) {
          controller.current = null;
          turnConversation.current = null;
          // A stream that ended without `turn.end` leaves the composer usable.
          setThread((t) => (isBusy(t) ? { ...t, status: 'idle', tools: [], activeMessageId: null } : t));
        }
      }
    },
    [conversationId, locale, onConversation, online, run],
  );

  // Aborting only stops reading: the API keeps writing until it's cancelled.
  const stop = React.useCallback(() => {
    const id = turnConversation.current ?? current.current.conversationId;
    controller.current?.abort();
    if (id) void cancelAdvisorTurn(id);
  }, []);

  const updateBlock = React.useCallback((block: AdvisorBlock) => setThread((t) => replaceBlock(t, block)), []);
  const dismissError = React.useCallback(() => setThread((t) => clearError(t)), []);

  return {
    thread,
    quota: thread.quota ?? quota,
    loading,
    loadError,
    reload: load,
    online,
    send,
    stop,
    updateBlock,
    dismissError,
  };
}
