import { useTranslations } from 'use-intl';
import { Info } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { TextLink } from '@/components/finance/text-link';

/** Spending no cap counts: without a category and in categories without a cap. */
export function OutsideCapsNote({
  uncategorized,
  uncapped,
}: {
  uncategorized: string | null;
  uncapped: string | null;
}) {
  const t = useTranslations('budgets.outside');
  if (!uncategorized && !uncapped) return null;
  return (
    <TwView className="flex-row items-start gap-3 rounded-input bg-track-60 p-4">
      <Icon icon={Info} size={16} color="--on-surface-variant" />
      <TwView className="flex-1 gap-1">
        <Text weight="medium" className="text-sm">
          {t('title')}
        </Text>
        {uncategorized ? (
          <TwView>
            <Text className="text-sm text-on-surface-variant">
              {t('uncategorized', { amount: uncategorized })}
            </Text>
            <TextLink href="/history?review=1" label={t('categorize')} />
          </TwView>
        ) : null}
        {uncapped ? (
          <Text className="text-sm text-on-surface-variant">
            {t('uncapped', { amount: uncapped })}
          </Text>
        ) : null}
      </TwView>
    </TwView>
  );
}
