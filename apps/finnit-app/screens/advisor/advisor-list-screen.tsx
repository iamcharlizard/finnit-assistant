import * as React from 'react';
import { Alert } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { Plus } from 'lucide-react-native';

import {
  conversationsPageOf,
  deleteAllConversations,
  deleteConversation,
  fetchConversations,
  renameConversation,
  type ConversationsPage,
} from '@finnit/core/advisor/api';
import { ADVISOR_SCREEN_QUERY, type AdvisorScreenData, type AdvisorStatus, type ApiAdvisorConversation } from '@finnit/core/advisor/request';
import { dayKeyOf, longDate, relativeDayLabel, todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { Screen } from '@/components/shell/screen';
import { toastError } from '@/lib/feedback/toasts';
import { useFeatureState } from '@/lib/features/features-provider';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useSyncState } from '@/lib/offline/use-sync-state';

import { ConsentPanel } from './components/consent-panel';
import { ConversationRow } from './components/conversation-row';
import { GateState } from './components/gate-state';
import { RenameSheet } from './components/rename-sheet';
import { screenGate } from './components/use-advisor-gate';

const PAGE = 20;

/** The advisor's home: the conversations (newest first), a new one, rename and delete. */
export function AdvisorListScreen() {
  const featureState = useFeatureState('advisor');
  const enabled = featureState === 'on';
  const t = useTranslations('advisor');
  const router = useRouter();
  const run = useGql();
  const l = useLocalizer();
  const { online } = useSyncState();
  const [{ data, fetching, error }, reexecute] = useQuery<AdvisorScreenData>({
    query: ADVISOR_SCREEN_QUERY,
    variables: { first: PAGE },
    pause: !enabled,
  });
  const [accepted, setAccepted] = React.useState<AdvisorStatus | null>(null);
  const [more, setMore] = React.useState<ConversationsPage | null>(null);
  const [renaming, setRenaming] = React.useState<ApiAdvisorConversation | null>(null);

  const refresh = React.useCallback(() => {
    setMore(null);
    reexecute({ requestPolicy: 'network-only' });
  }, [reexecute]);
  // Back from a chat: its new title and order.
  useFocusEffect(React.useCallback(() => refresh(), [refresh]));

  // Unknown (first start, flags not answered yet): wait on the loading state.
  if (featureState === 'off') return <Redirect href="/dashboard" />;

  // After "Aceptar", the API's answer wins once it knows: the one kept from
  // accepting may be older (the AI switched on or a message spent since).
  const fetched = data?.advisorStatus ?? null;
  const status = fetched?.consented ? fetched : (accepted ?? fetched);
  const gate = screenGate({ status, online, fetching, failed: Boolean(error) });
  const first = data ? conversationsPageOf(data.advisorConversations) : null;
  const conversations = [...(first?.conversations ?? []), ...(more?.conversations ?? [])];
  const page = more ?? first;
  const today = todayKey();
  const when = (iso: string) => {
    const key = dayKeyOf(iso);
    return key === today ? relativeDayLabel(key, today, l.locale) : longDate(key, today, l.locale);
  };

  const loadMore = async () => {
    if (!page?.endCursor) return;
    try {
      const next = await fetchConversations(run, { first: PAGE, after: page.endCursor });
      setMore((m) => ({ ...next, conversations: [...(m?.conversations ?? []), ...next.conversations] }));
    } catch (error) {
      toastError(t('toasts.loadMoreFailed'), error, l.t);
    }
  };
  // Deleting is online only (no "uploads later") and never undone.
  const remove = async (c: ApiAdvisorConversation) => {
    try {
      await deleteConversation(run, c.id);
      toast.success(t('conversations.deleted'));
    } catch (error) {
      toastError(t('toasts.deleteFailed'), error, l.t);
    }
    refresh();
  };
  const removeAll = async () => {
    try {
      const count = await deleteAllConversations(run);
      toast.success(t('conversations.allDeleted', { count }));
    } catch (error) {
      toastError(t('toasts.deleteAllFailed'), error, l.t);
    }
    refresh();
  };
  const confirmDelete = (c: ApiAdvisorConversation) =>
    Alert.alert(t('conversations.deleteTitle'), t('conversations.deleteBody'), [
      { text: t('conversations.cancel'), style: 'cancel' },
      {
        text: t('conversations.deleteConfirm'),
        style: 'destructive',
        onPress: () => void remove(c),
      },
    ]);
  const confirmDeleteAll = () =>
    Alert.alert(t('conversations.deleteAllTitle'), t('conversations.deleteAllBody'), [
      { text: t('conversations.cancel'), style: 'cancel' },
      {
        text: t('conversations.deleteAllConfirm'),
        style: 'destructive',
        onPress: () => void removeAll(),
      },
    ]);

  const ready = gate === 'ready';
  return (
    <Screen
      title={t('title')}
      help={t('subtitle')}
      back
      withBottomNav={false}
      refreshing={fetching && Boolean(data)}
      onRefresh={refresh}
      loading={gate === 'loading'}
      error={gate === 'error' ? error : undefined}
      headerTools={
        ready ? (
          <Button
            size="icon-sm"
            variant="ghost"
            icon={Plus}
            label={t('newConversation')}
            onPress={() => router.push({ pathname: '/advisor/[id]', params: { id: 'new' } })}
          />
        ) : null
      }
    >
      {gate === 'offline' || gate === 'disabled' || gate === 'ai_unavailable' ? (
        <GateState reason={gate} onRetry={gate === 'disabled' ? undefined : refresh} />
      ) : null}
      {gate === 'consent' ? <ConsentPanel
          onAccepted={(next) => {
            setAccepted(next);
            refresh();
          }}
          onDecline={() => router.back()} /> : null}
      {ready ? (
        <TwView className="gap-2">
          <Button
            label={t('newConversation')}
            icon={Plus}
            onPress={() => router.push({ pathname: '/advisor/[id]', params: { id: 'new' } })}
          />
          <Text weight="bold" className="mt-3 px-1 text-sm">
            {t('conversations.title')}
          </Text>
          {conversations.length === 0 ? (
            <Text className="px-1 text-sm text-on-surface-variant">{t('conversations.empty')}</Text>
          ) : null}
          {conversations.map((c) => (
            <ConversationRow
              key={c.id}
              conversation={c}
              when={when(c.lastMessageAt)}
              onOpen={() => router.push({ pathname: '/advisor/[id]', params: { id: c.id } })}
              onRename={() => setRenaming(c)}
              onDelete={() => confirmDelete(c)}
            />
          ))}
          {page?.hasNextPage ? (
            <Button variant="ghost" label={t('conversations.loadMore')} onPress={() => void loadMore()} />
          ) : null}
          {conversations.length > 0 ? (
            <Button variant="destructive" size="sm" className="mt-4 self-center" label={t('conversations.deleteAll')} onPress={confirmDeleteAll} />
          ) : null}
          <Text className="px-1 pt-2 text-center text-xs text-on-surface-variant">{t('disclaimer')}</Text>
        </TwView>
      ) : null}
      <RenameSheet
        key={renaming?.id ?? 'none'}
        initial={renaming ? (renaming.title ?? '') : null}
        onClose={() => setRenaming(null)}
        onSave={async (title) => {
          if (renaming) await renameConversation(run, renaming.id, title);
          refresh();
        }}
      />
    </Screen>
  );
}
