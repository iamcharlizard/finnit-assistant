'use client';

import { ChartColumn, ListChecks, Repeat, Sparkles } from 'lucide-react';

import { TabsList, TabsTrigger } from '@finnit/ui/components/ui/tabs';

import { TabCount } from '@/components/recurring/tab-count';
import type { SuggestionsState } from '@/hooks/use-recurring-suggestions';
import { useLocalizer } from '@/lib/i18n/client';

const TAB = 'flex-1 px-2 sm:flex-none sm:px-4';
const TAB_ICON = 'hidden sm:block';

/** Pagos' tab switch: Pagos, Recurrentes and Sugeridos (with counts), Resumen. */
export function PaymentsTabList({
  expenseCount,
  suggestions,
}: {
  expenseCount: number;
  suggestions: SuggestionsState;
}) {
  const { t } = useLocalizer();
  return (
    <TabsList aria-label={t('payments.tabs.label')} className="w-full sm:w-fit">
      <TabsTrigger value="payments" className={TAB}>
        <ListChecks aria-hidden className={TAB_ICON} />{' '}
        {t('payments.tabs.payments')}
      </TabsTrigger>
      <TabsTrigger value="recurring" className={TAB}>
        <Repeat aria-hidden className={TAB_ICON} />{' '}
        {t('payments.tabs.recurring')}
        <TabCount count={expenseCount} />
      </TabsTrigger>
      <TabsTrigger value="suggestions" className={TAB}>
        <Sparkles aria-hidden className={TAB_ICON} />{' '}
        {t('payments.tabs.suggestions')}
        {suggestions.status === 'ready' ? (
          <TabCount count={suggestions.items.length} highlight />
        ) : null}
      </TabsTrigger>
      <TabsTrigger value="summary" className={TAB}>
        <ChartColumn aria-hidden className={TAB_ICON} />{' '}
        {t('payments.tabs.summary')}
      </TabsTrigger>
    </TabsList>
  );
}
