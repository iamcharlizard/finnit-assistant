import * as React from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import {
  confirmStatement,
  deleteStatement,
  reprocessStatement,
  statementErrorMessage,
  updateLine,
  type LineChange,
  type ReprocessParser,
} from '@finnit/core/statements/api';
import { lineCounts } from '@finnit/core/statements/view';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { openApiFile } from '@/lib/files/open-api-file';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/**
 * A statement's changes (the web's useStatementActions): a line's category,
 * status or link, reading it again, confirming and deleting it (these two
 * after a confirmation), and opening its PDF. Each change reloads the
 * screen; `busy` is the line being saved or 'statement'.
 */
export function useStatementActions(statementId: string, reload: () => Promise<boolean>) {
  const router = useRouter();
  const l = useLocalizer();
  const t = useTranslations('statements');
  const tc = useTranslations('common');
  const gql = useGql();
  const [busy, setBusy] = React.useState<string | null>(null);

  const fail = (error: unknown) => toast.error(statementErrorMessage(error, l.t));

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    try {
      await action();
      await reload();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(null);
    }
  }

  const changeLine = (id: string, change: LineChange) => run(id, () => updateLine(id, change, gql));

  const reprocess = (parser: ReprocessParser) => run('statement', () => reprocessStatement(statementId, parser, gql));

  function askConfirm(pending: number, account: string) {
    Alert.alert(t('confirmTitle'), t('confirmDescription', { count: pending, account }), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('confirm'),
        onPress: () =>
          void run('statement', async () => {
            const confirmed = await confirmStatement(statementId, gql);
            const counts = lineCounts(confirmed.lines ?? []);
            toast.success(t('confirmed', { created: counts.created, matched: counts.matched }));
            emitTransactionsChanged();
            requestWidgetSync();
          }),
      },
    ]);
  }

  function askDelete() {
    Alert.alert(t('deleteTitle'), t('deleteDescription'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          setBusy('statement');
          deleteStatement(statementId, gql)
            .then(() => {
              toast.success(t('deleted'));
              if (router.canGoBack()) router.back();
              else router.replace('/statements');
            })
            .catch((error: unknown) => {
              fail(error);
              setBusy(null);
            });
        },
      },
    ]);
  }

  async function openPdf() {
    setBusy('pdf');
    try {
      await openApiFile(`/statements/${encodeURIComponent(statementId)}/file`, 'statements', `${statementId}.pdf`);
    } catch {
      toast.error(l.t('transaction.attachments.mobile.openFailed'));
    } finally {
      setBusy(null);
    }
  }

  return { busy, changeLine, reprocess, askConfirm, askDelete, openPdf };
}
