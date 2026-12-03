import { useTranslations } from 'use-intl';

import { filterSchedule, schedulePurchaseOptions, type ScheduleFilters } from '@finnit/core/debts/charge-schedule-view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ScheduleFilterBar } from '@/components/debts/schedule-filters';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { ScheduleRows, type ScheduleRowHandlers } from '../components/schedule-rows';
import type { DebtDetailView } from '../use-debt-detail';

/** The loan's payments, filtered (the filters stay while switching tabs). */
export function AmortizationTab({
  view,
  filters,
  onFilters,
  handlers,
}: {
  view: DebtDetailView;
  filters: ScheduleFilters;
  onFilters: (filters: ScheduleFilters) => void;
  handlers: ScheduleRowHandlers;
}) {
  const tf = useTranslations('debts.scheduleFilters');
  const l = useLocalizer();
  const filtered = filterSchedule(view.schedule, filters);
  return (
    <TwView className="gap-3">
      <ScheduleFilterBar
        filters={filters}
        purchases={schedulePurchaseOptions(view.debt, l.t)}
        shown={filtered.length}
        total={view.schedule.length}
        onChange={onFilters}
      />
      <Card className="gap-0 py-2">
        {filtered.length === 0 && view.schedule.length > 0 ? (
          <Text className="py-2 text-sm text-on-surface-variant">{tf('empty')}</Text>
        ) : (
          <ScheduleRows rows={filtered} {...handlers} />
        )}
      </Card>
    </TwView>
  );
}
