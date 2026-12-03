import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CalendarSearch, Inbox, SearchX } from 'lucide-react-native';

import {
  hasFilters,
  withPeriod,
  type HistoryFilters,
} from '@finnit/core/history/filters';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

/**
 * The history with nothing to show: a search to try in every month, no
 * results for the filters, an empty month (with the previous one) or no
 * movements at all.
 */
export function HistoryEmpty({
  filters,
  previous,
  onFiltersChange,
}: {
  filters: HistoryFilters;
  /** "Ver <mes anterior>", when the list shows a month. */
  previous: { label: string; onPress: () => void } | null;
  onFiltersChange: (next: HistoryFilters) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  if (filters.search && filters.period !== 'all') {
    return (
      <EmptyState
        icon={SearchX}
        title={t('history.noResultsTitle')}
        description={t('history.searchOtherMonths')}
        action={{
          label: t('history.searchAllTime'),
          onPress: () => onFiltersChange(withPeriod(filters, 'all')),
        }}
      />
    );
  }
  if (hasFilters(filters)) {
    return (
      <EmptyState
        icon={SearchX}
        title={t('history.noResultsTitle')}
        description={t('history.noResultsDescription')}
      />
    );
  }
  if (previous) {
    return (
      <EmptyState
        icon={CalendarSearch}
        title={t('history.emptyMonthTitle')}
        description={t('history.emptyMonthDescription')}
        action={previous}
      />
    );
  }
  return (
    <EmptyState
      icon={Inbox}
      title={t('history.emptyTitle')}
      description={t('history.emptyDescription')}
      action={{
        label: t('common.connectBank'),
        onPress: () => router.push('/connect-bank'),
      }}
    />
  );
}
