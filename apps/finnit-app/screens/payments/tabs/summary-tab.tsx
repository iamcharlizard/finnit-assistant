import { ScrollView, useWindowDimensions } from 'react-native';
import { useTranslations } from 'use-intl';
import { CalendarClock, CircleCheck, Landmark } from 'lucide-react-native';

import { buildCalendarSummary, maskCalendarSummary } from '@finnit/core/calendar/summary';
import type { DayKey } from '@finnit/core/finance/dates';
import { RECURRING_KINDS } from '@finnit/core/recurring/types';
import type { RecurringData } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';

import { MonthProgress, MonthsChart, SpendingBars } from '@/components/calendar/summary-charts';
import { SummaryCard } from '@/components/recurring/summary-card';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

const TEAL = '#00696e';
const GREEN = '#00a86b';
const PURPLE = '#6c72cb';
export const ALL = 'all';

/** The summary's own filters: one account or kind (all by default). */
function narrowData(data: RecurringData, account: string, kind: string): RecurringData {
  if (account === ALL && kind === ALL) return data;
  const fits = (e: { accountId: string | null; kind: string }) =>
    (account === ALL || (e.accountId ?? 'none') === account) && (kind === ALL || e.kind === kind);
  return {
    ...data,
    payments: data.payments.filter((p) => fits(p.recurringExpense)),
    expenses: data.expenses.filter(fits),
  };
}

/** Resumen: the month's totals and charts, by account and kind. */
export function SummaryTab({
  data,
  today,
  account,
  onAccountChange,
  kind,
  onKindChange,
}: {
  data: RecurringData;
  today: DayKey;
  account: string;
  onAccountChange: (account: string) => void;
  kind: string;
  onKindChange: (kind: string) => void;
}) {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const { width } = useWindowDimensions();
  const { hidden } = useAmountsVisibility();
  const built = buildCalendarSummary(narrowData(data, account, kind), today, l);
  const s = hidden ? maskCalendarSummary(built) : built;
  const cardWidth = Math.round(width * 0.72);

  return (
    <TwView className="gap-4">
      <TwView className="flex-row gap-3">
        <TwView className="flex-1">
          <Select
            label={tp('summaryFilters.account')}
            options={[
              { value: ALL, label: tp('summaryFilters.all') },
              ...[...new Map(data.payments.map((p) => [p.recurringExpense.accountId ?? 'none', p.recurringExpense.accountId])).keys()].map((id) => ({
                value: id,
                label: id === 'none' ? tp('filters.noAccount') : (data.accounts.find((a) => a.id === id)?.name ?? id),
              })),
            ]}
            value={account}
            onValueChange={onAccountChange}
            closeLabel={t('common.close')}
          />
        </TwView>
        <TwView className="flex-1">
          <Select
            label={tp('summaryFilters.kind')}
            options={[
              { value: ALL, label: tp('summaryFilters.all') },
              ...RECURRING_KINDS.filter((k) => data.payments.some((p) => p.recurringExpense.kind === k)).map((k) => ({
                value: k,
                label: t(`finance.recurringKinds.${k}`),
              })),
            ]}
            value={kind}
            onValueChange={onKindChange}
            closeLabel={t('common.close')}
          />
        </TwView>
      </TwView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }} snapToInterval={cardWidth + 12} decelerationRate="fast">
        <SummaryCard
          width={cardWidth}
          icon={CalendarClock}
          accent={TEAL}
          label={t('recurring.summary.toPay')}
          amount={s.totals.toPay}
          detail={t('recurring.summary.toPayDetail', { count: s.totals.toPayCount, period: s.monthLabel })}
        />
        <SummaryCard
          width={cardWidth}
          icon={CircleCheck}
          accent={GREEN}
          label={t('recurring.summary.paid')}
          amount={s.totals.paid}
          detail={t('recurring.summary.paidDetail', { count: s.totals.paidCount, period: s.monthLabel })}
        />
        <SummaryCard
          width={cardWidth}
          icon={Landmark}
          accent={PURPLE}
          label={t('recurring.summary.fixedMonthly')}
          amount={s.totals.fixedMonthly}
          detail={t('recurring.summary.fixedMonthlyDetail', { count: s.totals.activeCount })}
        />
      </ScrollView>
      {/* Its bars' heights would tell the amounts apart. */}
      {hidden ? null : <MonthsChart months={s.months} hasCardEstimate={s.hasCardEstimate} />}
      <MonthProgress progress={s.progress} monthLabel={s.monthLabel} hidden={hidden} />
      <SpendingBars title={t('calendar.summary.byKindTitle')} bars={s.byKind} hidden={hidden} />
      <SpendingBars title={t('calendar.summary.byAccountTitle')} bars={s.byAccount} hidden={hidden} />
    </TwView>
  );
}
