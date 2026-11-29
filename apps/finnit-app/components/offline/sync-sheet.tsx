import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CloudOff, RefreshCw } from 'lucide-react-native';

import { conflictFields, conflictKind } from '@finnit/core/offline/conflicts';
import type { Conflict, OutboxOp } from '@finnit/core/offline/types';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale } from '@/lib/i18n/i18n-provider';
import { offlineSync } from '@/lib/offline/sync-service';
import { fileQueue, type FileJob } from '@/lib/offline/file-queue';
import { useFileJobs, useSyncState } from '@/lib/offline/use-sync-state';

/** "29 nov 2026, 15:42" in Mexico City. */
function when(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Mexico_City',
  }).format(new Date(iso));
}

/**
 * The offline sheet: connection, last sync and "Sincronizar ahora", the
 * changes waiting to upload, the ones the server refused (discard or edit)
 * and the conflicts to resolve.
 */
export function SyncSheet({ onClose }: { onClose: () => void }) {
  const t = useTranslations('offline');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const status = useSyncState();
  const [resolving, setResolving] = React.useState<Conflict | null>(null);
  const router = useRouter();
  const files = useFileJobs();

  const review = (job: FileJob) => {
    if (!job.resultId) return;
    onClose();
    if (job.kind === 'receipt') router.push({ pathname: '/new-entry', params: { receipt: job.resultId } });
    else if (job.kind === 'screenshot') router.push({ pathname: '/screenshot/[id]', params: { id: job.resultId } });
  };
  const fileDetail = (job: FileJob) =>
    job.status === 'failed' && job.error ? t(`files.failed.${job.error}`) : `${t(`files.status.${job.status}`)} · ${when(job.createdAt, locale)}`;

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
              onPress={() => void offlineSync.sync()}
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
              {status.lastSyncAt ? t('lastSync', { when: when(status.lastSyncAt, locale) }) : t('neverSynced')}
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
            <Section title={t('conflictsTitle')}>
              {status.conflicts.map((conflict) => (
                <Row
                  key={conflict.opId}
                  label={labelOf(status.pending, status.rejected, conflict)}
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
            </Section>
          ) : null}

          {status.rejected.length > 0 ? (
            <Section title={t('rejectedTitle')}>
              {status.rejected.map((op) => (
                <Row
                  key={op.opId}
                  label={op.label}
                  detail={op.status === 'blocked' ? t('blocked') : (op.error ?? op.errorCode ?? '')}
                  action={{ label: t('discard'), onPress: () => void offlineSync.discard(op.opId) }}
                  secondary={op.entity === 'Transaction' && op.kind !== 'delete' ? { label: t('edit'), onPress: () => openRow(op) } : undefined}
                  danger
                />
              ))}
            </Section>
          ) : null}

          {files.length > 0 ? (
            <Section title={t('files.title', { count: files.length })}>
              {files.map((job) => (
                <Row
                  key={job.id}
                  label={`${t(`files.kind.${job.kind}`)} · ${job.name}`}
                  detail={fileDetail(job)}
                  danger={job.status === 'failed'}
                  action={
                    job.status === 'ready'
                      ? { label: t('files.review'), onPress: () => review(job) }
                      : job.status === 'failed'
                        ? { label: t('files.retry'), onPress: () => void fileQueue.retry(job.id) }
                        : undefined
                  }
                  secondary={
                    job.status === 'waiting' || job.status === 'failed'
                      ? { label: t('discard'), onPress: () => void fileQueue.discard(job.id) }
                      : undefined
                  }
                />
              ))}
            </Section>
          ) : null}

          <Section title={status.pending.length > 0 ? t('pendingTitle', { count: status.pending.length }) : t('nothingPending')}>
            {status.pending.map((op) => (
              <Row key={op.opId} label={op.label} detail={when(op.clientWrittenAt, locale)} />
            ))}
          </Section>
        </SheetBody>
      </Sheet>
      {resolving ? <ConflictSheet conflict={resolving} onClose={() => setResolving(null)} /> : null}
    </>
  );
}

function labelOf(pending: OutboxOp[], rejected: OutboxOp[], conflict: Conflict): string {
  return [...pending, ...rejected].find((op) => op.opId === conflict.opId)?.label ?? conflict.entity;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <TwView className="gap-2">
      <Text weight="medium" className="px-1 text-[11px] uppercase tracking-[0.15em] text-on-surface-variant">
        {title}
      </Text>
      {React.Children.count(children) > 0 ? (
        <TwView className="overflow-hidden rounded-[20px] border border-outline bg-surface">{children}</TwView>
      ) : null}
    </TwView>
  );
}

function Row({
  label,
  detail,
  action,
  secondary,
  danger,
}: {
  label: string;
  detail?: string;
  action?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  danger?: boolean;
}) {
  return (
    <TwView className="gap-2 border-b border-outline px-4 py-3 last:border-b-0">
      <Text weight="medium" numberOfLines={1} className="text-sm">
        {label}
      </Text>
      {detail ? <Text className={cn('text-xs', danger ? 'text-expense' : 'text-on-surface-variant')}>{detail}</Text> : null}
      {action || secondary ? (
        <TwView className="flex-row gap-2">
          {secondary ? <Button size="sm" variant="outline" label={secondary.label} onPress={secondary.onPress} /> : null}
          {action ? <Button size="sm" variant="outline" label={action.label} onPress={action.onPress} /> : null}
        </TwView>
      ) : null}
    </TwView>
  );
}

/** The two versions side by side, with when each was saved; the user keeps one. */
function ConflictSheet({ conflict, onClose }: { conflict: Conflict; onClose: () => void }) {
  const t = useTranslations('offline');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const kind = conflictKind(conflict);
  const fields = conflictFields(conflict);
  const show = (value: unknown): string => {
    if (value === null || value === undefined || value === '') return t('noValue');
    if (typeof value === 'boolean') return value ? t('yes') : t('no');
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return when(value, locale);
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };
  const fieldLabel = (field: string) => (t.has(`fields.${field}` as never) ? t(`fields.${field}` as never) : field);
  const choose = (choice: 'mine' | 'server') => {
    void offlineSync.resolve(conflict.opId, choice);
    onClose();
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('conflictsTitle')}
      description={kind === 'deleted-there' ? t('deletedThere') : kind === 'deleted-here' ? t('deletedHere') : t('conflictHint')}
      closeLabel={tc('close')}
      footer={
        <TwView className="gap-2">
          <Button
            label={kind === 'deleted-here' ? t('keepDeleted') : kind === 'deleted-there' ? t('restoreEdited') : t('keepMine')}
            onPress={() => choose('mine')}
            className="w-full"
          />
          <Button
            variant="outline"
            label={kind === 'deleted-there' ? t('keepDeleted') : kind === 'deleted-here' ? t('restoreEdited') : t('keepServer')}
            onPress={() => choose('server')}
            className="w-full"
          />
        </TwView>
      }
    >
      <SheetBody>
        <TwView className="flex-row gap-3">
          <Text weight="medium" className="flex-1 text-xs uppercase text-on-surface-variant">
            {t('mine')}
          </Text>
          <Text weight="medium" className="flex-1 text-xs uppercase text-on-surface-variant">
            {t('server')}
          </Text>
        </TwView>
        <TwView className="flex-row gap-3">
          <Text className="flex-1 text-xs text-on-surface-variant">{t('writtenAt', { when: when(conflict.mineWrittenAt, locale) })}</Text>
          <Text className="flex-1 text-xs text-on-surface-variant">
            {conflict.serverWrittenAt ? t('writtenAt', { when: when(conflict.serverWrittenAt, locale) }) : t('noValue')}
          </Text>
        </TwView>
        {fields.map((f) => (
          <TwView key={f.field} className="gap-1 rounded-[16px] border border-outline bg-surface p-3">
            <Text weight="medium" className="text-xs text-on-surface-variant">
              {fieldLabel(f.field)}
            </Text>
            <TwView className="flex-row gap-3">
              <Text className="flex-1 text-sm">{conflict.mine ? show(f.mine) : t('keepDeleted')}</Text>
              <Text className="flex-1 text-sm">{conflict.server ? show(f.server) : t('keepDeleted')}</Text>
            </TwView>
          </TwView>
        ))}
      </SheetBody>
    </Sheet>
  );
}
