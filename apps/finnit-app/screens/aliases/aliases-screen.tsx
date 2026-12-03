import * as React from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Tags, Text as TextIcon } from 'lucide-react-native';

import { deleteAlias, setAliasActive } from '@finnit/core/aliases/api';
import {
  ALIASES_QUERY,
  aliasesData,
  aliasesVariables,
  type AliasesResult,
} from '@finnit/core/aliases/request';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import { todayKey } from '@finnit/core/finance/dates';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { isPrivacyLocked } from '@finnit/core/privacy/pin';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { Screen } from '@/components/shell/screen';
import { useGql } from '@/lib/graphql/runner';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useOnTransactionsChanged } from '@/lib/transactions/events';
import { AliasCard } from './components/alias-card';

/** Configuración → Nombres automáticos: each with its pattern, spending, on/off and delete. */
export function AliasesScreen() {
  const t = useTranslations('aliases');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const today = todayKey();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const { view, loading, error, refreshing, refresh } = useView({
    query: ALIASES_QUERY,
    variables: aliasesVariables(today),
    build: (data: AliasesResult) => aliasesData(data, today),
  });
  // Unlocked with the PIN: reload (protected names show their patterns).
  useOnTransactionsChanged((id) => id === null && refresh());

  const fail = (e: unknown) => {
    if (isPrivacyLocked(e)) router.push('/privacy-unlock');
    else toast.error(requestErrorMessage(e, l.t));
  };

  async function toggle(alias: ApiMerchantAlias, active: boolean) {
    setBusyId(alias.id);
    try {
      await setAliasActive(alias, active, gql);
      refresh();
    } catch (e) {
      fail(e);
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
              toast.success(t('toasts.deleted'));
              refresh();
            } catch (e) {
              fail(e);
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  }

  return (
    <Screen
      title={t('title')}
      help={t('subtitle')}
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
                  onDelete={() => askDelete(alias)}
                />
              ))}
            </>
          )}
        </TwView>
      ) : null}
    </Screen>
  );
}
