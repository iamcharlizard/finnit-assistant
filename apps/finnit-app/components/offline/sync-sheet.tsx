import * as React from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CloudOff, RefreshCw } from 'lucide-react-native';

import { syncTime } from '@finnit/core/offline/conflict-values';
import { conflictKind } from '@finnit/core/offline/conflicts';
import type { Conflict, OutboxOp } from '@finnit/core/offline/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { ListGroup, ListGroupRow } from '@finnit/ui-native/components/ui/list-group';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError } from '@/lib/feedback/toasts';
import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';
import { offlineSync } from '@/lib/offline/sync-service';
import { fileQueue, type FileJob, type UploadProblem } from '@/lib/offline/file-queue';
import { useFileJobs, useSyncState } from '@/lib/offline/use-sync-state';
import { ConflictSheet } from './conflict-sheet';
import { useConflictLabel, useOpLabel, useRefusal } from './use-op-labels';

/**
 * The offline sheet: connection, last sync and "Sincronizar ahora", the
 * changes waiting to upload, the ones the server refused (discard or edit)
 * and the conflicts to resolve.
 */
export function SyncSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations('offline');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const l = useLocalizer();
  const status = useSyncState();
  const [resolving, setResolving] = React.useState<Conflict | null>(null);
  const router = useRouter();
  const files = useFileJobs();
  const labelText = useOpLabel();
  const refusal = useRefusal();
  const conflictLabel = useConflictLabel();

  const review = (job: FileJob) => {
    if (!job.resultId) return;
    onClose();
    if (job.kind === 'receipt') router.push({ pathname: '/new-entry', params: { receipt: job.resultId } });
    else if (job.kind === 'screenshot') router.push({ pathname: '/screenshot/[id]', params: { id: job.resultId } });
  };
  const fileDetail = (job: FileJob) => {
    if (job.status === 'failed' && job.error) return t(`files.failed.${job.error}`);
    // Waiting after a try that failed: say why, not just "Esperando conexión".
    const status = job.status === 'waiting' && job.problem ? waitingLabel(job.problem) : t(`files.status.${job.status}`);
    return `${status} · ${syncTime(job.createdAt, locale)}`;
  };
  const waitingLabel = ({ status, detail }: UploadProblem) => {
    if (status === 0) return detail ? t('files.problem.noResponseDetail', { detail }) : t('files.problem.noResponse');
    if (status === 401) return t('files.problem.session');
    if (status === 429) return t('files.problem.rateLimited');
    return t('files.problem.server', { status });
  };

  const syncNow = async () => {
    const outcome = await offlineSync.sync();
    if (outcome === 'ok') toast.success(t('toasts.synced'));
    else if (outcome === 'offline') toast.warning(t('toasts.offline'), { description: t('syncNeedsConnection') });
    else if (outcome === 'error') toast.error(t('toasts.syncFailed'), { description: t('toasts.syncFailedHint') });
  };
  // Discarding can't be undone: asked first.
  const confirmDiscard = (title: string, body: string, discard: () => Promise<void>, done: string) =>
    Alert.alert(title, body, [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: t('discard'),
        style: 'destructive',
        onPress: () => {
          discard().then(
            () => toast.success(done),
            (error: unknown) => toastError(t('toasts.discardFailed'), error, l.t),
          );
        },
      },
    ]);
  const discardOp = (op: OutboxOp) =>
    confirmDiscard(t('toasts.discardConfirmTitle'), t('toasts.discardConfirmBody'), () => offlineSync.discard(op.opId), t('toasts.discarded'));
  const discardFile = (job: FileJob) =>
    confirmDiscard(t('toasts.discardFileConfirmTitle'), t('toasts.discardFileConfirmBody'), () => fileQueue.discard(job.id), t('toasts.fileDiscarded'));
  const retryFile = (job: FileJob) => {
    toast.info(t('toasts.retrying'), { description: `${t(`files.kind.${job.kind}`)} · ${job.name}` });
    void fileQueue.retry(job.id);
  };

  const openRow = (op: OutboxOp) => {
    if (op.entity !== 'Transaction' || !op.entityId) return;
    onClose();
    router.push({ pathname: '/transaction/[id]', params: { id: op.entityId } });
  };

  return (
    <>
      <Sheet
        open={!resolving}
        onOpenChange={(next) => !next && onClose()}
        title={t('title')}
        closeLabel={tc('close')}
        footer={
          <TwView className="gap-2">
            <Button
              icon={RefreshCw}
              label={status.syncing ? t('syncing') : t('syncNow')}
              disabled={!status.online || status.syncing || status.signedOut}
              onPress={() => void syncNow()}
              className="w-full"
            />
            {!status.online ? (
              <Text className="text-center text-xs text-on-surface-variant">{t('syncNeedsConnection')}</Text>
            ) : null}
          </TwView>
        }
      >
        <SheetBody>
          <TwView className="gap-1">
            <TwView className="flex-row items-center gap-2">
              {!status.online ? <Icon icon={CloudOff} size={18} color="--on-surface-variant" /> : null}
              <Text weight="bold" className="text-base">
                {status.online ? t('online') : t('offline')}
              </Text>
            </TwView>
            <Text className="text-sm text-on-surface-variant">
              {status.lastSyncAt ? t('lastSync', { when: syncTime(status.lastSyncAt, locale) }) : t('neverSynced')}
            </Text>
            {!status.online ? <Text className="mt-1 text-sm text-on-surface-variant">{t('offlineHint')}</Text> : null}
            {status.signedOut ? (
              <Text className="mt-1 text-sm text-expense">
                {t('signedOut', { count: status.pending.length + status.rejected.length })}
              </Text>
            ) : null}
          </TwView>

          {status.progress !== null ? (
            <TwView className="gap-2">
              <Text className="text-sm">{t('firstDownload', { percent: Math.round(status.progress * 100) })}</Text>
              <Progress value={Math.round(status.progress * 100)} />
            </TwView>
          ) : null}

          {status.conflicts.length > 0 ? (
            <ListGroup title={t('conflictsTitle')}>
              {status.conflicts.map((conflict) => (
                <ListGroupRow
                  key={conflict.opId}
                  label={conflictLabel([...status.held, ...status.pending, ...status.rejected], conflict)}
                  detail={
                    conflictKind(conflict) === 'deleted-there'
                      ? t('deletedThere')
                      : conflictKind(conflict) === 'deleted-here'
                        ? t('deletedHere')
                        : t('conflictHint')
                  }
                  action={{ label: t('resolve'), onPress: () => setResolving(conflict) }}
                  danger
                />
              ))}
            </ListGroup>
          ) : null}

          {status.rejected.length > 0 ? (
            <ListGroup title={t('rejectedTitle')}>
              {status.rejected.map((op) => (
                <ListGroupRow
                  key={op.opId}
                  label={labelText(op.label)}
                  detail={refusal(op)}
                  action={{ label: t('discard'), onPress: () => discardOp(op) }}
                  secondary={op.entity === 'Transaction' && op.kind !== 'delete' ? { label: t('edit'), onPress: () => openRow(op) } : undefined}
                  danger
                />
              ))}
            </ListGroup>
          ) : null}

          {files.length > 0 ? (
            <ListGroup title={t('files.title', { count: files.length })}>
              {files.map((job) => (
                <ListGroupRow
                  key={job.id}
                  label={`${t(`files.kind.${job.kind}`)} · ${job.name}`}
                  detail={fileDetail(job)}
                  danger={job.status === 'failed'}
                  action={
                    job.status === 'ready'
                      ? { label: t('files.review'), onPress: () => review(job) }
                      : job.status === 'failed'
                        ? { label: t('files.retry'), onPress: () => retryFile(job) }
                        : undefined
                  }
                  secondary={
                    job.status === 'waiting' || job.status === 'failed'
                      ? { label: t('discard'), onPress: () => discardFile(job) }
                      : undefined
                  }
                />
              ))}
            </ListGroup>
          ) : null}

          <ListGroup title={status.pending.length > 0 ? t('pendingTitle', { count: status.pending.length }) : t('nothingPending')}>
            {status.pending.map((op) => (
              <ListGroupRow key={op.opId} label={labelText(op.label)} detail={syncTime(op.clientWrittenAt, locale)} />
            ))}
          </ListGroup>
        </SheetBody>
      </Sheet>
      {resolving ? <ConflictSheet conflict={resolving} onClose={() => setResolving(null)} /> : null}
    </>
  );
}
