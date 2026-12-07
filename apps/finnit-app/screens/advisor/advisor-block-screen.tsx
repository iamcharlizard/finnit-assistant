import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { X } from 'lucide-react-native';

import { TwPressable, TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { getAdvisorBlock } from '@/lib/advisor/block-store';
import { useAdvisorFormat } from '@/lib/advisor/use-advisor-format';

import { AdvisorBlockView } from './blocks/block-view';

/**
 * An advisor block full screen (`/advisor-block?key=`, a full-screen
 * modal): every row of a table, taller charts. The block comes from the
 * in-memory store; a stale key (the app restarted) just closes.
 */
export function AdvisorBlockScreen() {
  const t = useTranslations('advisor.blocks');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const format = useAdvisorFormat();
  const { key } = useLocalSearchParams<{ key: string }>();
  const block = getAdvisorBlock(key);

  return (
    <TwView className="flex-1 bg-background" style={{ paddingTop: insets.top + 8 }}>
      <TwView className="flex-row items-center justify-end px-4 pb-2">
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={() => router.back()}
          className="size-11 items-center justify-center rounded-full active:bg-track"
        >
          <Icon icon={X} size={22} />
        </TwPressable>
      </TwView>
      <TwScrollView className="flex-1" contentContainerClassName="px-4" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        {block ? (
          <AdvisorBlockView block={block} format={format} variant="full" />
        ) : (
          <Text className="text-sm text-on-surface-variant">{t('gone')}</Text>
        )}
      </TwScrollView>
    </TwView>
  );
}
