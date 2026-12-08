import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import {
  CONFIRM_SCREENSHOT_MUTATION,
  DISCARD_SCREENSHOT_MUTATION,
  SCREENSHOT_IMPORT_QUERY,
  SET_SCREENSHOT_ACCOUNT_MUTATION,
  UPDATE_SCREENSHOT_LINE_MUTATION,
  type ScreenshotImport,
  type ScreenshotLineChange,
} from '@finnit/core/screenshots/graphql';
import { unlinkedPayments } from '@finnit/core/screenshots/payments';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useGql } from '@/lib/graphql/runner';
import { fileQueue } from '@/lib/offline/file-queue';
import { emitTransactionsChanged } from '@/lib/transactions/events';

const POLL_MS = 3_000;

/**
 * A screenshot's import: loaded (and asked again every few seconds while
 * the server still reads it), with the account, line changes, saving and
 * discarding it.
 */
export function useScreenshotImport(id: string) {
  const t = useTranslations('screenshots');
  const gql = useGql();
  const router = useRouter();
  const [shot, setShot] = React.useState<ScreenshotImport | null>(null);
  const [loadError, setLoadError] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    gql<{ screenshotImport: ScreenshotImport }>(SCREENSHOT_IMPORT_QUERY, { id })
      .then((result) => {
        setLoadError(false);
        setShot(result.screenshotImport);
      })
      .catch(() => setLoadError(true));
  }, [gql, id]);
  React.useEffect(load, [load]);

  // Opened while the server still reads it: ask again every few seconds.
  const reading = shot?.status === 'uploaded' || shot?.status === 'processing';
  React.useEffect(() => {
    if (!reading) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [reading, load]);

  async function run<T>(action: () => Promise<T>, failure: string): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await action();
    } catch {
      setError(failure);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function chooseAccount(accountId: string) {
    if (!shot || shot.account?.id === accountId) return;
    const next = await run(
      async () => (await gql<{ setScreenshotAccount: ScreenshotImport }>(SET_SCREENSHOT_ACCOUNT_MUTATION, { id: shot.id, accountId })).setScreenshotAccount,
      t('errors.accountFailed'),
    );
    if (next) setShot(next);
  }

  async function changeLine(lineId: string, change: ScreenshotLineChange): Promise<boolean> {
    const next = await run(
      async () => (await gql<{ updateScreenshotLine: ScreenshotImport }>(UPDATE_SCREENSHOT_LINE_MUTATION, { lineId, input: change })).updateScreenshotLine,
      t('errors.lineFailed'),
    );
    if (next) setShot(next);
    return next !== null;
  }

  async function finish() {
    await fileQueue.reviewed(id).catch(() => undefined);
    emitTransactionsChanged();
    router.back();
  }

  async function save() {
    if (!shot) return;
    const count = shot.lines.filter((line) => line.status === 'pending').length;
    const saved = await run(
      () => gql<{ confirmScreenshotImport: ScreenshotImport }>(CONFIRM_SCREENSHOT_MUTATION, { id: shot.id }),
      t('errors.saveFailed'),
    );
    if (saved === null) return;
    // Saved, but a payment couldn't be linked (a personal loan's with another amount).
    const unlinked = unlinkedPayments(saved.confirmScreenshotImport);
    if (unlinked.length > 0) {
      toast.error(t('toasts.unlinked', { count: unlinked.length, names: unlinked.map((u) => u.merchant).join(', ') }));
    } else {
      toast.success(count > 0 ? t('toasts.saved', { count }) : t('toasts.savedNone'));
    }
    await finish();
  }

  async function discard() {
    if (!shot) return;
    const done = await run(() => gql(DISCARD_SCREENSHOT_MUTATION, { id: shot.id }), t('errors.discardFailed'));
    if (done === null) return;
    toast.success(t('toasts.discarded'));
    await finish();
  }

  return { shot, loadError, reading, busy, error, load, chooseAccount, changeLine, finish, save, discard };
}
