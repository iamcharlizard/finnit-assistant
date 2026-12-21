import * as React from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';

import { advisorErrorText, quotaExhausted, quotaHint } from '@finnit/core/advisor/errors';
import type { AdvisorQuota, AdvisorSendBody } from '@finnit/core/advisor/events';
import { ADVISOR_STATUS_QUERY, type AdvisorStatus } from '@finnit/core/advisor/request';
import type { AdvisorSuggestionView } from '@finnit/core/advisor/suggestions';
import { isBusy } from '@finnit/core/advisor/turn-state';
import { TwScrollView, TwTextInput, TwView } from '@finnit/ui-native/lib/tw';
import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { useKeyboardHeight } from '@finnit/ui-native/lib/use-keyboard-height';

import { PageHeader } from '@/components/shell/page-header';
import { useAdvisorFormat } from '@/lib/advisor/use-advisor-format';
import { useFeatureState } from '@/lib/features/features-provider';

import { BlockActionsProvider, type BlockActions } from './blocks/block-actions';
import { Composer } from './components/composer';
import { ConsentPanel } from './components/consent-panel';
import { GateState } from './components/gate-state';
import { MessageList } from './components/message-list';
import { QuickActions } from './components/quick-actions';
import { screenGate } from './components/use-advisor-gate';
import { useAdvisorTurn } from './components/use-advisor-turn';

const quotaOf = (s: AdvisorStatus | null): AdvisorQuota | null =>
  s
    ? {
        dailyLimit: s.dailyLimit,
        dailyLeft: s.dailyLeft,
        monthlyLimit: s.monthlyLimit,
        monthlyLeft: s.monthlyLeft,
        dailyResetAt: s.dailyResetAt,
        monthlyResetAt: s.monthlyResetAt,
      }
    : null;

/**
 * A conversation with the advisor (`/advisor/<id>`, `new` for a fresh
 * one): the messages, streamed as they're written, and the composer pinned
 * above the keyboard. Before the first message, the consent.
 */
export function AdvisorChatScreen() {
  const featureState = useFeatureState('advisor');
  const enabled = featureState === 'on';
  const t = useTranslations('advisor');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const format = useAdvisorFormat();
  const { id } = useLocalSearchParams<{ id: string }>();
  const routeId = id && id !== 'new' ? id : null;
  const [{ data, fetching, error }, reexecute] = useQuery<{ advisorStatus: AdvisorStatus }>({
    query: ADVISOR_STATUS_QUERY,
    requestPolicy: 'network-only',
    pause: !enabled,
  });
  const [accepted, setAccepted] = React.useState<AdvisorStatus | null>(null);
  // After "Aceptar", the API's answer wins once it knows: the one kept from
  // accepting may be older (the AI switched on or a message spent since).
  const fetched = data?.advisorStatus ?? null;
  const status = fetched?.consented ? fetched : (accepted ?? fetched);
  const onConversation = React.useCallback((newId: string) => router.setParams({ id: newId }), [router]);
  const turn = useAdvisorTurn({ conversationId: routeId, quota: quotaOf(status), onConversation });
  const { thread, send } = turn;
  const [text, setText] = React.useState('');
  const input = React.useRef<React.ComponentRef<typeof TwTextInput>>(null);
  const busy = isBusy(thread);

  const blockActions = React.useMemo<BlockActions>(
    () => ({ answer: (answer) => void send({ answer }), replace: turn.updateBlock, busy }),
    [send, turn.updateBlock, busy],
  );

  // Unknown (first start, flags not answered yet): wait on the loading state.
  if (featureState === 'off') return <Redirect href="/dashboard" />;

  const gate = screenGate({ status, online: turn.online, fetching, failed: Boolean(error) });
  const exhausted = quotaExhausted(turn.quota);
  const disabled = !turn.online || Boolean(exhausted);
  const hint = !turn.online
    ? t('errors.offline')
    : exhausted
      ? advisorErrorText(exhausted, format.localizer)
      : quotaHint(turn.quota, format.localizer);

  const submit = (body: AdvisorSendBody) => {
    if (disabled) return;
    void send(body);
  };
  const sendText = () => {
    const value = text.trim();
    if (!value) return;
    setText('');
    submit({ text: value });
  };
  const pick = (s: AdvisorSuggestionView) => {
    if (s.prefill) {
      setText(s.text);
      input.current?.focus();
    } else submit({ text: s.text });
  };
  const retry = () => {
    const failed = [...thread.messages].reverse().find((m) => m.role === 'user' && m.status === 'error');
    if (!failed) return turn.dismissError();
    submit(failed.answer ? { answer: failed.answer } : { text: failed.text });
  };

  const title = thread.title || t('title');
  const centered = (child: React.ReactNode) => (
    <TwScrollView className="flex-1" contentContainerClassName="gap-4 px-4 py-4">
      {child}
    </TwScrollView>
  );

  return (
    <TwView className="flex-1" style={{ paddingTop: insets.top + 8 }}>
      <TwView className="px-4 pb-2">
        <PageHeader title={title} back />
      </TwView>
      {gate === 'loading' || (gate === 'ready' && turn.loading) ? (
        <TwView className="flex-1 items-center justify-center">
          <LogoSpinner size={40} accessibilityLabel={t('thinking')} />
        </TwView>
      ) : gate === 'consent' ? (
        centered(<ConsentPanel
            onAccepted={(next) => {
              setAccepted(next);
              reexecute({ requestPolicy: 'network-only' });
            }}
            onDecline={() => router.back()} />)
      ) : gate === 'offline' || gate === 'disabled' || gate === 'ai_unavailable' ? (
        centered(<GateState reason={gate} onRetry={() => reexecute({ requestPolicy: 'network-only' })} />)
      ) : gate === 'error' || turn.loadError ? (
        centered(
          <GateState
            reason={turn.online ? 'ai_unavailable' : 'offline'}
            onRetry={() => {
              reexecute({ requestPolicy: 'network-only' });
              void turn.reload();
            }}
          />,
        )
      ) : (
        <BlockActionsProvider value={blockActions}>
          <MessageList
            thread={thread}
            format={format}
            disabled={disabled || busy}
            onSuggestion={pick}
            onRetry={retry}
            onDismissError={turn.dismissError}
          />
          <TwView style={{ paddingBottom: keyboard > 0 ? keyboard + 8 : Math.max(insets.bottom, 12) }}>
            {thread.messages.length > 0 ? <QuickActions onPick={pick} disabled={disabled || busy} /> : null}
            <Composer
              value={text}
              onChangeText={setText}
              onSend={sendText}
              onStop={turn.stop}
              busy={busy}
              disabled={disabled}
              hint={hint}
              inputRef={input}
            />
          </TwView>
        </BlockActionsProvider>
      )}
    </TwView>
  );
}
