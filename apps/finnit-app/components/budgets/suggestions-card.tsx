import { useTranslations } from 'use-intl';
import { Sparkles } from 'lucide-react-native';

import type { SuggestionItem } from '@finnit/core/budgets/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { CategoryTile } from './category-tile';

/** Caps suggested from the last months' average spending. */
export function SuggestionsCard({
  suggestions,
  total,
  months,
  busy,
  onUse,
}: {
  suggestions: SuggestionItem[];
  total: string;
  months: number;
  busy: boolean;
  onUse: () => void;
}) {
  const t = useTranslations('budgets.suggestions');
  if (suggestions.length === 0) return null;
  return (
    <TwView className="gap-4 rounded-card border border-outline bg-surface p-5">
      <TwView className="flex-row items-start gap-3">
        <Icon icon={Sparkles} size={20} color="--violet-ink" />
        <TwView className="flex-1 gap-0.5">
          <Text accessibilityRole="header" weight="bold" className="text-base">
            {t('title')}
          </Text>
          <Text className="text-sm text-on-surface-variant">
            {t('description', { count: months })}
          </Text>
        </TwView>
      </TwView>
      <TwView>
        {suggestions.map((s, index) => (
          <TwView
            key={s.categoryId}
            className={cn(
              'flex-row items-center gap-3 py-2.5',
              index > 0 && 'border-t border-outline',
            )}
          >
            <CategoryTile iconKey={s.iconKey} color={s.color} size={36} />
            <TwView className="min-w-0 flex-1">
              <Text weight="medium" numberOfLines={1} className="text-sm">
                {s.name}
              </Text>
              <Text className="text-xs text-on-surface-variant">
                {t('average', { amount: s.averageLabel })}
              </Text>
            </TwView>
            <Text
              weight="bold"
              className="text-sm"
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {s.capLabel}
            </Text>
          </TwView>
        ))}
      </TwView>
      <TwView className="flex-row flex-wrap items-center justify-between gap-3 border-t border-outline pt-3">
        <Text className="text-sm text-on-surface-variant">
          {t('total', { amount: total })}
        </Text>
        <Button
          variant="secondary"
          label={t('use')}
          onPress={onUse}
          disabled={busy}
        />
      </TwView>
    </TwView>
  );
}
