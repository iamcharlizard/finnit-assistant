import * as React from 'react';
import { Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Plus, Tags, Text as TextIcon } from 'lucide-react-native';

import { deleteAlias, setAliasActive } from '@finnit/core/aliases/api';
import {
  ALIASES_QUERY,
  aliasesData,
  aliasesVariables,
  type AliasesResult,
} from '@finnit/core/aliases/request';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import { todayKey } from '@finnit/core/finance/dates';
import { isPrivacyLocked } from '@finnit/core/privacy/pin';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';

import { Screen } from '@/components/shell/screen';
import { toastError, toastSaved, toastUndoable } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged, useOnTransactionsChanged } from '@/lib/transactions/events';
import { AliasCard } from './components/alias-card';
import { AliasSheet } from './components/alias-sheet';

/**
 * Configuración → Nombres automáticos: each with its pattern, spending,
 * on/off, edit and delete; "+" creates one.
 */
export function AliasesScreen() {
  const t = useTranslations('aliases');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const today = todayKey();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  // The sheet: null closed, { alias: null } creating. `unlocking` hides it
  // (keeping what was typed) while the privacy PIN is asked.
  const [editing, setEditing] = React.useState<{ alias: ApiMerchantAlias | null } | null>(null);
  const [unlocking, setUnlocking] = React.useState(false);
  const { view, loading, error, refreshing, refresh } = useView({
    query: ALIASES_QUERY,
    variables: aliasesVariables(today),
    build: (data: AliasesResult) => aliasesData(data, today),
  });
  // Unlocked with the PIN: reload (protected names show their patterns).
  useOnTransactionsChanged((id) => id === null && refresh());
  // Back from the PIN (entered or not): the sheet shows again.
  useFocusEffect(React.useCallback(() => setUnlocking(false), [setUnlocking]));

  const fail = (e: unknown, title: string) => {
    if (isPrivacyLocked(e)) router.push('/privacy-unlock');
    else toastError(title, e, l.t);
  };

  async function toggle(alias: ApiMerchantAlias, active: boolean) {
    setBusyId(alias.id);
    try {
      await setAliasActive(alias, active, gql);
      refresh();
      // The opposite switch puts it back as it was.
      toastUndoable(t(active ? 'toasts.activated' : 'toasts.deactivated'), () => setAliasActive(alias, !active, gql), l.t, {
        after: refresh,
      });
    } catch (e) {
      fail(e, t(active ? 'toasts.activateFailed' : 'toasts.deactivateFailed'));
    } finally {
      setBusyId(null);
    }
  }

  function askDelete(alias: ApiMerchantAlias) {
    Alert.alert(
      t('deleteDialog.title', { name: alias.displayName }),
      t('deleteDialog.description'),
      [
        { text: tc('cancel'), style: 'cancel' },
        {
          text: t('deleteDialog.confirm'),
          style: 'destructive',
          onPress: async () => {
            setBusyId(alias.id);
            try {
              await deleteAlias(alias.id, gql);
              toastSaved(t('toasts.deleted'), l.t);
              refresh();
            } catch (e) {
              fail(e, t('toasts.deleteFailed'));
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  }

  const create = () => setEditing({ alias: null });

  return (
    <Screen
      title={t('title')}
      help={t('subtitle')}
      headerTools={
        view ? <Button size="icon-sm" variant="ghost" icon={Plus} label={t('new')} onPress={create} /> : null
      }
      back
      withBottomNav={false}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {view ? (
        <TwView className="gap-4">
          <Button
            variant="link"
            icon={Tags}
            label={t('categorizeLink')}
            className="self-start"
            onPress={() =>
              router.navigate({ pathname: '/history', params: { review: '1' } })
            }
          />
          {view.aliases.length === 0 ? (
            <EmptyState
              icon={TextIcon}
              title={t('emptyTitle')}
              description={t('emptyDescription')}
              action={{ label: t('new'), onPress: create }}
            />
          ) : (
            <>
              <Text className="px-1 text-xs text-on-surface-variant">
                {t('count', { count: view.aliases.length })}
              </Text>
              {view.aliases.map((alias) => (
                <AliasCard
                  key={alias.id}
                  alias={alias}
                  transferAccount={
                    alias.transferAccountId
                      ? view.accountNames[alias.transferAccountId]
                      : undefined
                  }
                  month={view.month}
                  busy={busyId === alias.id}
                  onToggle={(active) => void toggle(alias, active)}
                  onEdit={() => setEditing({ alias })}
                  onDelete={() => askDelete(alias)}
                />
              ))}
            </>
          )}
        </TwView>
      ) : null}
      {view && editing ? (
        <AliasSheet
          open={!unlocking}
          alias={editing.alias}
          categories={view.categories}
          accounts={view.accountNames}
          onClose={() => setEditing(null)}
          onLocked={() => {
            setUnlocking(true);
            // After the sheet slides away: iOS presents one modal at a time.
            setTimeout(() => router.push('/privacy-unlock'), 350);
          }}
          onSaved={(saved, created) => {
            setEditing(null);
            toastSaved(t(created ? 'toasts.created' : 'toasts.updated', { name: saved.displayName }), l.t);
            // Lists elsewhere show the new names (this screen reloads too).
            emitTransactionsChanged();
          }}
        />
      ) : null}
    </Screen>
  );
}
