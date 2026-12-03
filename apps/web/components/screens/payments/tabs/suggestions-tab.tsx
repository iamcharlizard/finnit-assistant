'use client';

import { toast } from '@finnit/ui/components/ui/toaster';

import { SuggestionsSection } from '@/components/recurring/suggestions-section';
import type { useRecurringSuggestions } from '@/hooks/use-recurring-suggestions';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  dismissSuggestion,
  recurringErrorMessage,
} from '@finnit/core/recurring/api';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';

/** "Sugeridos": recurring payments detected in the movements. */
export function SuggestionsTab({
  suggestions,
  today,
  onAdd,
  onLoan,
}: {
  suggestions: ReturnType<typeof useRecurringSuggestions>;
  today: string;
  onAdd: (suggestion: ApiRecurringSuggestion) => void;
  onLoan: (suggestion: ApiRecurringSuggestion) => void;
}) {
  const { t } = useLocalizer();

  async function dismiss(suggestion: ApiRecurringSuggestion, index: number) {
    // Off the list right away; back in place if the API refuses.
    suggestions.remove(suggestion.fingerprint);
    try {
      await dismissSuggestion(suggestion.fingerprint, gql);
      toast.success(
        t('recurring.toasts.dismissed', { name: suggestion.suggestedName }),
      );
    } catch (error) {
      suggestions.restore(suggestion, index);
      toast.error(recurringErrorMessage(error, t));
    }
  }

  return (
    <SuggestionsSection
      state={suggestions.state}
      today={today}
      onRetry={() => void suggestions.reload()}
      onAdd={onAdd}
      onLoan={onLoan}
      onDismiss={dismiss}
    />
  );
}
