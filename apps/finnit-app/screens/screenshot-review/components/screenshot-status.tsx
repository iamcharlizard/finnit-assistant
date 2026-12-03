import type { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';

import type { ScreenshotImport } from '@finnit/core/screenshots/graphql';
import { TwView } from '@finnit/ui-native/lib/tw';
import { useToken } from '@finnit/ui-native/theme/theme-root';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { FormSheetScreen } from '@/components/shell/form-sheet';

/**
 * A screenshot with nothing to review yet: it couldn't load, it is still
 * being read, or it failed (already saved, discarded or unreadable).
 */
export function ScreenshotStatus({
  shot,
  loadError,
  reading,
  onRetry,
  onClose,
  onFinish,
}: {
  shot: ScreenshotImport | null;
  loadError: boolean;
  reading: boolean;
  onRetry: () => void;
  onClose: () => void;
  onFinish: () => void;
}) {
  const t = useTranslations('screenshots');
  const tc = useTranslations('common');
  const tint = useToken('--brand-ink');
  let body: ReactNode;
  if (loadError && !shot) {
    body = (
      <TwView className="items-center gap-3 py-16">
        <Text className="text-center text-sm text-on-surface-variant">{tc('unreachable')}</Text>
        <Button variant="outline" label={tc('retry')} onPress={onRetry} />
      </TwView>
    );
  } else if (!shot || reading) {
    body = (
      <TwView className="items-center gap-3 py-16">
        <ActivityIndicator color={tint} />
        {shot ? <Text className="text-center text-sm text-on-surface-variant">{t('readingHint')}</Text> : null}
      </TwView>
    );
  } else {
    const reason = shot.status === 'confirmed' ? 'alreadyConfirmed' : shot.status === 'discarded' ? 'discarded' : 'readFailed';
    body = (
      <TwView className="gap-3 py-4">
        <Text className="text-sm text-on-surface-variant">{t(`failed.${reason}`)}</Text>
        <Button label={t('actions.close')} onPress={onFinish} className="w-full" />
      </TwView>
    );
  }
  const title = reading ? t('titles.reading') : shot && shot.status !== 'needs_review' ? t('titles.failed') : t('titles.review');
  return (
    <FormSheetScreen title={title} back={{ kind: 'close', label: t('actions.close'), onPress: onClose }}>
      {body}
    </FormSheetScreen>
  );
}
