import * as React from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useTranslations } from 'use-intl';
import { Camera, CloudOff, File as FileIcon, FileText, Image as ImageIcon, Paperclip, RotateCcw, Trash2, X } from 'lucide-react-native';

import { uploadErrorKey } from '@finnit/core/new-entry/errors';
import type { Translate } from '@finnit/core/i18n/translator';
import { removeAttachment, transactionErrorMessage } from '@finnit/core/transaction-detail/api';
import type { AttachmentView } from '@finnit/core/transaction-detail/view';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { useToken } from '@finnit/ui-native/theme/theme-root';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { API_ORIGIN } from '@/lib/api/config';
import { cameraAllowed } from '@/lib/feedback/camera-permission';
import { toastError, toastSaved } from '@/lib/feedback/toasts';
import { UploadError, uploadFile, type LocalFile } from '@/lib/files/upload';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { fileQueue, type FileJob } from '@/lib/offline/file-queue';
import { offlineSync } from '@/lib/offline/sync-service';
import { useFileJobs, useSyncState } from '@/lib/offline/use-sync-state';
import { readItem } from '@/lib/session/storage';

type Source = 'camera' | 'library' | 'document';

function imageFile(asset: ImagePicker.ImagePickerAsset): LocalFile {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  return { uri: asset.uri, name: asset.fileName ?? `photo.${mimeType.split('/')[1] ?? 'jpg'}`, mimeType };
}

async function pickFile(source: Source, t: Translate): Promise<LocalFile | null> {
  if (source === 'document') {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    const asset = result.canceled ? null : result.assets[0];
    return asset ? { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? 'application/pdf' } : null;
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };
  if (source === 'camera' && !(await cameraAllowed(t))) return null;
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  return asset ? imageFile(asset) : null;
}

/** The attachment, downloaded with the session's token into the cache. */
async function download(attachment: AttachmentView): Promise<File> {
  const dir = new Directory(Paths.cache, 'attachments');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const ext = /\.([a-z0-9]{1,5})$/i.exec(attachment.name)?.[1] ?? (attachment.meta.startsWith('PDF') ? 'pdf' : 'jpg');
  const target = new File(dir, `${attachment.id}.${ext.toLowerCase()}`);
  if (target.exists) return target;
  const token = readItem('accessToken');
  return File.downloadFileAsync(`${API_ORIGIN}/attachments/${encodeURIComponent(attachment.id)}/file`, target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

/**
 * A movement's files (the web's AttachmentsCard): open, delete, and add one
 * from the camera, the photo library or a PDF. Offline, or on a movement
 * that hasn't reached the server yet, the file waits in the offline queue
 * (listed here as "Esperando conexión") and uploads when it can.
 */
export function AttachmentsSection({
  transactionId,
  attachments,
  onChanged,
}: {
  transactionId: string;
  attachments: AttachmentView[];
  /** An attachment was added or removed: reload the movement. */
  onChanged: () => void;
}) {
  const t = useTranslations('transaction.attachments');
  const tt = useTranslations('transaction');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const tint = useToken('--brand-ink');
  const sync = useSyncState();
  const jobs = useFileJobs().filter((job) => job.kind === 'attachment' && job.transactionId === transactionId);
  const [choosing, setChoosing] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Made on this phone and not on the server yet: only the queue can attach to it.
  const madeOffline = [...sync.pending, ...sync.rejected].some((op) =>
    op.effects.some((e) => e.kind === 'put' && e.entity === 'Transaction' && e.id === transactionId),
  );

  async function queue(file: LocalFile) {
    try {
      await fileQueue.enqueue('attachment', file, { transactionId });
      toast.warning(tt('toasts.attachmentQueued'), { description: t('mobile.queued') });
      if (offlineSync.getStatus().online) void fileQueue.process();
    } catch {
      toast.error(tt('toasts.attachmentUploadFailed'), { description: l.t('newEntry.errors.uploadFailed') });
    }
  }

  async function add(source: Source) {
    setChoosing(false);
    const file = await pickFile(source, l.t);
    if (!file) return;
    if (!sync.online || madeOffline) return queue(file);
    setUploading(true);
    try {
      await uploadFile(`/transactions/${transactionId}/attachments`, file, {}, { 'Idempotency-Key': Crypto.randomUUID() });
      toastSaved(tt('toasts.attachmentUploaded'), l.t);
      onChanged();
    } catch (error) {
      const status = error instanceof UploadError ? error.status : 0;
      if (status === 0) await queue(file);
      else toast.error(tt('toasts.attachmentUploadFailed'), { description: l.t(`newEntry.errors.${uploadErrorKey(status)}`) });
    } finally {
      setUploading(false);
    }
  }

  async function open(attachment: AttachmentView) {
    setBusyId(attachment.id);
    try {
      const file = await download(attachment);
      await file.preview();
    } catch {
      toast.error(tt('toasts.openFileFailed'), { description: t('mobile.openFailedHint') });
    } finally {
      setBusyId(null);
    }
  }

  function askRemove(attachment: AttachmentView) {
    Alert.alert(t('removeTitle'), t('removeDescription', { name: attachment.name }), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: tt('delete'),
        style: 'destructive',
        onPress: () => {
          setBusyId(attachment.id);
          removeAttachment(attachment.id, gql)
            .then(() => {
              toastSaved(tt('toasts.attachmentRemoved'), l.t);
              onChanged();
            })
            .catch((error: unknown) => toastError(tt('toasts.attachmentRemoveFailed'), error, l.t, transactionErrorMessage))
            .finally(() => setBusyId(null));
        },
      },
    ]);
  }

  return (
    <TwView className="gap-3">
      <TwView className="flex-row items-center gap-2 px-1">
        <Icon icon={Paperclip} size={16} color="--brand-ink" />
        <Text weight="medium" className="text-xs uppercase tracking-widest text-on-surface-variant">
          {t('title')}
        </Text>
      </TwView>
      {attachments.length === 0 && jobs.length === 0 ? <Text className="px-1 text-sm text-on-surface-variant">{t('empty')}</Text> : null}
      {attachments.map((attachment) => (
        <TwView key={attachment.id} className="flex-row items-center gap-3 rounded-xl border border-outline bg-surface p-3">
          <TwPressable
            accessibilityRole="button"
            accessibilityLabel={t('mobile.open', { name: attachment.name })}
            disabled={!attachment.href || busyId !== null}
            onPress={() => void open(attachment)}
            className="min-w-0 flex-1 flex-row items-center gap-3"
          >
            {busyId === attachment.id ? <ActivityIndicator color={tint} /> : <Icon icon={attachment.meta.startsWith('PDF') ? FileText : FileIcon} size={20} color="--on-surface-variant" />}
            <TwView className="min-w-0 flex-1">
              <Text weight="medium" numberOfLines={1} className="text-sm">
                {attachment.name}
              </Text>
              <Text className="text-xs text-on-surface-variant">{attachment.meta}</Text>
            </TwView>
          </TwPressable>
          <Button
            variant="ghost"
            size="icon-sm"
            icon={Trash2}
            label={t('remove', { name: attachment.name })}
            disabled={busyId !== null}
            onPress={() => askRemove(attachment)}
          />
        </TwView>
      ))}
      {jobs.map((job) => (
        <QueuedRow key={job.id} job={job} />
      ))}
      {uploading ? (
        <TwView className="flex-row items-center justify-center gap-2 py-2">
          <ActivityIndicator color={tint} />
          <Text className="text-sm text-on-surface-variant">{t('mobile.uploading')}</Text>
        </TwView>
      ) : (
        <Button variant="outline" icon={Paperclip} label={t('mobile.add')} onPress={() => setChoosing(true)} />
      )}
      <Sheet open={choosing} onOpenChange={setChoosing} title={t('mobile.add')} description={t('dropHint')} closeLabel={tc('close')}>
        <TwView className="gap-2 pb-2">
          <Button icon={Camera} label={t('mobile.camera')} onPress={() => void add('camera')} />
          <Button variant="outline" icon={ImageIcon} label={t('mobile.library')} onPress={() => void add('library')} />
          <Button variant="outline" icon={FileText} label={t('mobile.document')} onPress={() => void add('document')} />
        </TwView>
      </Sheet>
    </TwView>
  );
}

/** One file waiting in the offline queue for this movement. */
function QueuedRow({ job }: { job: FileJob }) {
  const t = useTranslations('transaction.attachments');
  const to = useTranslations('offline');
  const tc = useTranslations('common');

  function retry() {
    toast.info(to('toasts.retrying'));
    void fileQueue.retry(job.id);
  }

  // The copy on the phone goes: ask first.
  function discard() {
    Alert.alert(to('toasts.discardFileConfirmTitle'), to('toasts.discardFileConfirmBody'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: to('discard'),
        style: 'destructive',
        onPress: () =>
          void fileQueue.discard(job.id).then(
            () => toast.success(to('toasts.fileDiscarded')),
            () => undefined,
          ),
      },
    ]);
  }

  const tint = useToken('--brand-ink');
  const failed = job.status === 'failed';
  return (
    <TwView className="flex-row items-center gap-3 rounded-xl border border-dashed border-outline p-3">
      {job.status === 'uploading' ? <ActivityIndicator color={tint} /> : <Icon icon={CloudOff} size={20} color={failed ? '--expense' : '--on-surface-variant'} />}
      <TwView className="min-w-0 flex-1">
        <Text weight="medium" numberOfLines={1} className="text-sm">
          {job.name}
        </Text>
        <Text className={failed ? 'text-xs text-expense' : 'text-xs text-on-surface-variant'}>
          {failed ? t(`mobile.failed.${job.error ?? 'failed'}`) : job.status === 'uploading' ? t('mobile.uploading') : t('mobile.waiting')}
        </Text>
      </TwView>
      {failed && (job.error === 'failed' || job.error === null) ? (
        <Button variant="ghost" size="icon-sm" icon={RotateCcw} label={t('mobile.retry', { name: job.name })} onPress={retry} />
      ) : null}
      {job.status !== 'uploading' ? (
        <Button
          variant="ghost"
          size="icon-sm"
          icon={failed ? Trash2 : X}
          label={t('mobile.discard', { name: job.name })}
          onPress={discard}
        />
      ) : null}
    </TwView>
  );
}
