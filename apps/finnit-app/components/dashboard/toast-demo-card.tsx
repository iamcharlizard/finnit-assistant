import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { showUpdateToast } from '@/components/shell/update-banner';
import { toastUndoable } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { openSyncSheet } from '@/lib/offline/sync-sheet-bus';
import { useToastPosition } from '@/lib/preferences/toast-position';

/**
 * TEMPORARY (remove once the new toasts are reviewed): Inicio's buttons
 * that show each kind of notice, the app update one and a sync failure,
 * and switch where they appear.
 */
export function ToastDemoCard() {
  const t = useTranslations('dashboard.toastDemo');
  const tu = useTranslations('common.appUpdate');
  const ts = useTranslations('settings');
  const to = useTranslations('offline.toasts');
  const l = useLocalizer();
  const [position, setPosition] = useToastPosition();

  const buttons: { label: string; onPress: () => void }[] = [
    {
      label: t('success'),
      // A harmless undo: nothing to put back.
      onPress: () => toastUndoable(t('successTitle'), async () => undefined, l.t, { description: t('successBody') }),
    },
    {
      label: t('error'),
      onPress: () => toast.error(t('errorTitle'), { description: t('errorBody') }),
    },
    { label: t('warning'), onPress: () => toast.warning(t('warningTitle'), { description: t('warningBody') }) },
    { label: t('info'), onPress: () => toast.info(t('infoTitle')) },
    {
      label: t('update'),
      onPress: () =>
        showUpdateToast(
          { title: tu('ready'), description: tu('readyBody'), restart: tu('restart'), later: tu('later') },
          () => toast.success(tu('restart')),
        ),
    },
    {
      label: t('sync'),
      onPress: () =>
        toast.error(to('rejected', { count: 2 }), {
          id: 'sync-rejected',
          description: t('syncBody'),
          actions: [{ label: to('review'), onPress: openSyncSheet }],
        }),
    },
  ];

  return (
    <TwView className="gap-3 rounded-2xl border border-dashed border-outline p-4">
      <Text weight="bold" className="text-sm">
        {t('title')}
      </Text>
      <TwView className="flex-row flex-wrap gap-2">
        {buttons.map((button) => (
          <Button key={button.label} size="sm" variant="outline" label={button.label} onPress={button.onPress} />
        ))}
      </TwView>
      <Segmented
        accessibilityLabel={t('position')}
        options={(['top', 'bottom'] as const).map((value) => ({ value, label: ts(`toastPositions.${value}`) }))}
        value={position}
        onValueChange={setPosition}
      />
    </TwView>
  );
}
