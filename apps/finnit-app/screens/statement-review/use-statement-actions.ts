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

import { toastError, toastSaved } from '@/lib/feedback/toasts';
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

  const fail = (failed: string, error: unknown) => toastError(failed, error, l.t, statementErrorMessage);

  /** Runs `action` and reloads; `failed` is what the error toast says didn't work. */
  async function run(key: string, failed: string, action: () => Promise<unknown>) {
    setBusy(key);
    try {
      await action();
      await reload();
    } catch (error) {
      fail(failed, error);
    } finally {
      setBusy(null);
    }
  }

  const changeLine = (id: string, change: LineChange) =>
    run(id, t('toasts.lineFailed'), () => updateLine(id, change, gql));

  const reprocess = (parser: ReprocessParser) =>
    run('statement', t('toasts.reprocessFailed'), async () => {
      await reprocessStatement(statementId, parser, gql);
      toast.info(t('toasts.reprocessing'), { description: t('processingHint') });
    });

  function askConfirm(pending: number, account: string) {
    Alert.alert(t('confirmTitle'), t('confirmDescription', { count: pending, account }), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('confirm'),
        onPress: () =>
          void run('statement', t('toasts.confirmFailed'), async () => {
            const confirmed = await confirmStatement(statementId, gql);
            const counts = lineCounts(confirmed.lines ?? []);
            toastSaved(t('confirmed', { created: counts.created, matched: counts.matched }), l.t);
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
              toastSaved(t('deleted'), l.t);
              if (router.canGoBack()) router.back();
              else router.replace('/statements');
            })
            .catch((error: unknown) => {
              fail(t('toasts.deleteFailed'), error);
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
      toast.error(t('toasts.openFailed'), { description: l.t('transaction.attachments.mobile.openFailedHint') });
    } finally {
      setBusy(null);
    }
  }

  return { busy, changeLine, reprocess, askConfirm, askDelete, openPdf };
}
