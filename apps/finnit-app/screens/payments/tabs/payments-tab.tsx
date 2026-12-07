import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CalendarCheck, SearchX } from 'lucide-react-native';

import { fullDate, type DayKey } from '@finnit/core/finance/dates';
import {
  applyPaymentFilters,
  paymentFilterChoices,
  paymentFilterParams,
  type PaymentFilters,
} from '@finnit/core/recurring/payment-filters';
import type { PaymentItem, RecurringScreenView } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentFiltersBar } from '@/components/recurring/payment-filters-bar';
import { PaymentListItem } from '@/components/recurring/payment-list-item';
import type { usePaymentActions } from '@/components/recurring/use-payment-actions';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { hrefParam } from '@/lib/nav/href';

import { CardDateList } from '../components/card-date-list';
import { PaymentsCalendar } from '../components/payments-calendar';

/** Pagos: the month's payments, narrowed by the day picked and the filters. */
export function PaymentsTab({
  view,
  date,
  today,
  selectedDay,
  onSelectDay,
  calendarOpen,
  onToggleCalendar,
  filters,
  onFiltersChange,
  actions,
}: {
  view: RecurringScreenView;
  date: DayKey;
  today: DayKey;
  selectedDay: DayKey | null;
  onSelectDay: (day: DayKey | null) => void;
  calendarOpen: boolean;
  onToggleCalendar: () => void;
  filters: PaymentFilters;
  onFiltersChange: (next: PaymentFilters) => void;
  actions: ReturnType<typeof usePaymentActions>;
}) {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const router = useRouter();

  const dayPayments = selectedDay ? view.payments.filter((p) => p.day === selectedDay) : view.payments;
  const shownPayments = applyPaymentFilters(dayPayments, filters);
  const choices = paymentFilterChoices(view.payments, tp('filters.noAccount'));
  const cardDates = selectedDay ? view.cardDates.filter((c) => c.day === selectedDay) : view.cardDates;
  const periodName = selectedDay ? fullDate(selectedDay, l.locale) : view.periodLabel;

  function setFilter(next: PaymentFilters) {
    onFiltersChange(next);
    router.setParams(paymentFilterParams(next));
  }

  const goTo = (href: string) => {
    onSelectDay(null);
    router.setParams({ date: hrefParam(href, 'date') });
  };

  function openPayment(item: PaymentItem) {
    const debtId = item.debtId;
    // A personal loan's open payment is paid to its lender right here.
    if (debtId) void actions.openLoan(item, () => router.push({ pathname: '/planning/debts/[id]', params: { id: debtId } }));
    else router.push({ pathname: '/payments/[expenseId]', params: { expenseId: item.expenseId } });
  }

  return (
    <TwView className="gap-4">
      <PaymentsCalendar
        view={view}
        month={date}
        today={today}
        selectedDay={selectedDay}
        onSelectDay={onSelectDay}
        open={calendarOpen}
        onToggle={onToggleCalendar}
        onGoTo={goTo}
      />
      <PaymentFiltersBar
        filters={filters}
        onChange={setFilter}
        kinds={choices.kinds}
        accounts={choices.accounts}
        count={shownPayments.length}
      />
      {selectedDay ? (
        <TwView className="flex-row items-center justify-between gap-2 px-1">
          <Text accessibilityRole="header" weight="bold" className="flex-1 text-base">
            {t('recurring.panel.dayTitle', { date: fullDate(selectedDay, l.locale) })}
          </Text>
          <Button variant="ghost" size="sm" label={t('recurring.panel.showPeriod')} onPress={() => onSelectDay(null)} />
        </TwView>
      ) : null}
      {cardDates.length > 0 && filters.kinds.length === 0 ? <CardDateList items={cardDates} locale={l.locale} /> : null}
      {shownPayments.length === 0 ? (
        <EmptyState
          icon={dayPayments.length > 0 ? SearchX : CalendarCheck}
          title={
            dayPayments.length > 0 && (filters.q || filters.kinds.length || filters.accounts.length)
              ? tp('empty.filtered')
              : tp(filters.showPaid ? 'empty.all' : 'empty.pending', { period: periodName })
          }
        />
      ) : (
        <TwView className="gap-2">
          {shownPayments.map((item) => (
            <PaymentListItem
              key={item.key}
              item={item}
              busy={actions.busyKey === item.key}
              onAction={(action) => actions.run(item, action)}
              onOpen={() => openPayment(item)}
            />
          ))}
        </TwView>
      )}
    </TwView>
  );
}
