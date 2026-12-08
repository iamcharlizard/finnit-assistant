import { useTranslations } from 'use-intl';
import { SearchCheck } from 'lucide-react-native';

import type { DayKey } from '@finnit/core/finance/dates';
import { maskSuggestionCard, toSuggestionCard } from '@finnit/core/recurring/suggestions';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';

import { SuggestionCard } from '@/components/recurring/suggestion-card';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

import type { RecurringActions } from '../use-recurring-actions';

/** Sugeridos: recurring expenses found in the movements, to add or dismiss. */
export function SuggestionsTab({
  suggestions,
  loading,
  failed,
  onRetry,
  today,
  actions,
}: {
  /** The ones still pending (without those added or dismissed). */
  suggestions: ApiRecurringSuggestion[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  today: DayKey;
  actions: RecurringActions;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const { hidden } = useAmountsVisibility();

  if (loading) {
    return <Text className="py-6 text-center text-on-surface-variant">{t('recurring.suggestions.loading')}</Text>;
  }
  if (failed) {
    return (
      <TwView className="items-center gap-3 py-6">
        <Text className="text-center text-on-surface-variant">{t('recurring.suggestions.loadError')}</Text>
        <Button variant="outline" label={t('recurring.suggestions.retry')} onPress={onRetry} />
      </TwView>
    );
  }
  if (suggestions.length === 0) return <EmptyState icon={SearchCheck} title={t('recurring.suggestions.empty')} />;

  return (
    <TwView className="gap-3">
      <Text className="px-1 text-sm text-on-surface-variant">{t('recurring.suggestions.subtitle')}</Text>
      {suggestions.map((suggestion) => (
        <SuggestionCard
          key={suggestion.fingerprint}
          card={hidden ? maskSuggestionCard(toSuggestionCard(suggestion, today, l)) : toSuggestionCard(suggestion, today, l)}
          busy={actions.busyKey === suggestion.fingerprint}
          onAdd={() => void actions.addSuggestion(suggestion)}
          onDismiss={() => void actions.dismiss(suggestion)}
        />
      ))}
    </TwView>
  );
}
