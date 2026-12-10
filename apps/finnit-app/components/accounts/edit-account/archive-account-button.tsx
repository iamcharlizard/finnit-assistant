import * as React from 'react';
import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import { Archive, ArchiveRestore } from 'lucide-react-native';

import { accountErrorMessage, setAccountArchived } from '@finnit/core/accounts/api';
import { Button } from '@finnit/ui-native/components/ui/button';

import { toastSaved, toastUndoable } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/** Archive (after asking) or bring back an account (the web's ArchiveAccountButton). */
export function ArchiveAccountButton({
  accountId,
  label,
  archived,
  disabled,
  onDone,
  onError,
}: {
  accountId: string;
  label: string;
  archived: boolean;
  disabled?: boolean;
  onDone: (archived: boolean) => void;
  onError: (message: string) => void;
}) {
  const t = useTranslations('accounts.archive');
  const l = useLocalizer();
  const gql = useGql();
  const [working, setWorking] = React.useState(false);

  async function run(next: boolean) {
    setWorking(true);
    try {
      await setAccountArchived(accountId, next, gql);
      if (next) {
        // Unarchiving puts it back exactly as it was.
        toastUndoable(l.t('accounts.toasts.archived'), () => setAccountArchived(accountId, false, gql), l.t, {
          after: () => {
            emitTransactionsChanged();
            requestWidgetSync();
          },
        });
      } else {
        toastSaved(l.t('accounts.toasts.unarchived'), l.t);
      }
      onDone(next);
    } catch (error) {
      onError(accountErrorMessage(error, l.t));
    } finally {
      setWorking(false);
    }
  }

  function ask() {
    Alert.alert(t('confirmTitle', { name: label }), t('confirmDescription'), [
      { text: l.t('common.cancel'), style: 'cancel' },
      { text: t('confirm'), style: 'destructive', onPress: () => void run(true) },
    ]);
  }

  return (
    <Button
      variant={archived ? 'outline' : 'destructive'}
      icon={archived ? ArchiveRestore : Archive}
      label={working ? t('working') : archived ? t('unarchive') : t('archive')}
      disabled={disabled || working}
      onPress={archived ? () => void run(false) : ask}
      className="w-full"
    />
  );
}
