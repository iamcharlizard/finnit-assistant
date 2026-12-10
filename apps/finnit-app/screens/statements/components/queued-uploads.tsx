import { Alert } from 'react-native';
import { useTranslations } from 'use-intl';
import { CloudOff } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { fileQueue, type FileJob } from '@/lib/offline/file-queue';

/** PDFs picked without a connection: they show here until they upload. */
export function QueuedUploads({ jobs, cards }: { jobs: FileJob[]; cards: { value: string; label: string }[] }) {
  const tOffline = useTranslations('offline');
  const tc = useTranslations('common');
  const l = useLocalizer();
  if (jobs.length === 0) return null;
  // Discarding can't be undone: asked first.
  const discard = (job: FileJob) =>
    Alert.alert(tOffline('toasts.discardFileConfirmTitle'), tOffline('toasts.discardFileConfirmBody'), [
      { text: tc('cancel'), style: 'cancel' },
      {
        text: tOffline('discard'),
        style: 'destructive',
        onPress: () => {
          fileQueue.discard(job.id).then(
            () => toast.success(tOffline('toasts.fileDiscarded')),
            (error: unknown) => toastError(tOffline('toasts.discardFailed'), error, l.t),
          );
        },
      },
    ]);
  return (
    <TwView className="gap-2">
      {jobs.map((job) => (
        <TwView key={job.id} className="flex-row items-center gap-3 rounded-2xl bg-surface p-4">
          <TwView className="size-11 items-center justify-center rounded-chip bg-track">
            <Icon icon={CloudOff} size={20} color="--on-surface-variant" />
          </TwView>
          <TwView className="min-w-0 flex-1 gap-0.5">
            <TwView className="flex-row flex-wrap items-center gap-2">
              <Text weight="medium" numberOfLines={1} className="shrink text-sm">
                {cards.find((c) => c.value === job.fields.accountId)?.label ?? job.name}
              </Text>
              <Badge variant={job.status === 'failed' ? 'expense' : 'muted'} label={tOffline(`files.status.${job.status}`)} />
            </TwView>
            <Text numberOfLines={1} className="text-xs text-on-surface-variant">
              {job.status === 'failed' && job.error ? tOffline(`files.failed.${job.error}`) : job.name}
            </Text>
          </TwView>
          {job.status === 'failed' ? (
            <Button size="sm" variant="outline" label={tOffline('discard')} onPress={() => discard(job)} />
          ) : null}
        </TwView>
      ))}
    </TwView>
  );
}
