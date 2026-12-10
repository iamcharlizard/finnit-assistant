import * as React from 'react';
import { Image } from 'expo-image';
import type { File } from 'expo-file-system';
import { useTranslations } from 'use-intl';
import { ImageOff, Maximize2 } from 'lucide-react-native';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { cachedApiFile } from '@/lib/files/open-api-file';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

type State = { status: 'loading' } | { status: 'ready'; file: File } | { status: 'failed' };

/**
 * The uploaded screenshot next to what was read from it: a thumbnail that
 * opens full screen in the system preview (pinch to zoom), so each movement
 * can be checked against the original. Blurred while "Ocultar montos" is on
 * (the screenshot shows amounts); opening it is still the user's choice.
 */
export function ScreenshotPreview({ id }: { id: string }) {
  const t = useTranslations('screenshots.review.preview');
  const { hidden } = useAmountsVisibility();
  const [state, setState] = React.useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    cachedApiFile(`/screenshots/${encodeURIComponent(id)}/file`, 'screenshots', id).then(
      (file) => live && setState({ status: 'ready', file }),
      () => live && setState({ status: 'failed' }),
    );
    return () => {
      live = false;
    };
  }, [id, attempt]);

  async function open() {
    if (state.status === 'failed') {
      setState({ status: 'loading' });
      setAttempt((n) => n + 1);
      return;
    }
    if (state.status !== 'ready') return;
    try {
      await state.file.preview();
    } catch {
      toast.error(t('openFailed'), { description: t('openFailedHint') });
    }
  }

  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={state.status === 'failed' ? t('failed') : t('open')}
      disabled={state.status === 'loading'}
      onPress={() => void open()}
      className="flex-row items-center gap-3 rounded-xl border border-outline p-2 active:opacity-70"
    >
      <TwView className="h-20 w-12 overflow-hidden rounded-lg bg-track">
        {state.status === 'ready' ? (
          <Image
            source={{ uri: state.file.uri }}
            contentFit="cover"
            contentPosition="top"
            blurRadius={hidden ? 12 : 0}
            style={{ width: '100%', height: '100%' }}
            accessibilityIgnoresInvertColors
          />
        ) : state.status === 'loading' ? (
          <Skeleton className="h-full w-full" />
        ) : (
          <TwView className="h-full w-full items-center justify-center">
            <Icon icon={ImageOff} size={18} color="--on-surface-variant" />
          </TwView>
        )}
      </TwView>
      <TwView className="min-w-0 flex-1 gap-0.5">
        <Text weight="medium" className="text-sm">
          {t('title')}
        </Text>
        <Text className="text-xs text-on-surface-variant">{state.status === 'failed' ? t('failed') : t('hint')}</Text>
      </TwView>
      {state.status === 'ready' ? <Icon icon={Maximize2} size={18} color="--on-surface-variant" /> : null}
    </TwPressable>
  );
}
