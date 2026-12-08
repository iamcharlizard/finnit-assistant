import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import { firstDayOf, fullDate, monthOf, shiftMonth, todayKey, weekdayNames, type DayKey } from '@finnit/core/finance/dates';
import { applyPaymentFilters, DEFAULT_PAYMENT_FILTERS } from '@finnit/core/recurring/payment-filters';
import { RECURRING_QUERY, recurringData, recurringVariables, type RecurringResult } from '@finnit/core/recurring/request';
import { buildRecurringView, maskRecurringView, type PaymentItem } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { RecurringCalendar } from '@finnit/ui-native/components/finance/recurring-calendar';
import { Button } from '@finnit/ui-native/components/ui/button';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { LogoSpinner } from '@finnit/ui-native/components/ui/logo-spinner';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentListItem } from '@/components/recurring/payment-list-item';
import { usePaymentActions } from '@/components/recurring/use-payment-actions';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

/**
 * Inicio's "Próximos pagos" as a calendar: every payment of the month
 * (recurring and loans' installments), and under it the day tapped (today
 * at first) or, with no day, what is still to pay that month. The
 * payments' own actions work here too.
 */
export function UpcomingCalendar() {
  const t = useTranslations();
  const td = useTranslations('dashboard');
  const l = useLocalizer();
  const router = useRouter();
  const today = todayKey();
  const [month, setMonth] = React.useState<DayKey>(today);
  const [selectedDay, setSelectedDay] = React.useState<DayKey | null>(today);
  const actions = usePaymentActions({ today });
  const { hidden } = useAmountsVisibility();
  const { view: built, loading, refresh } = useView({
    query: RECURRING_QUERY,
    variables: recurringVariables('month', month),
    build: (data: RecurringResult, loc) => buildRecurringView(recurringData(data), { view: 'month', date: month, today }, loc),
  });
  useOnTransactionsChanged(() => void refresh());
  const view = built && hidden ? maskRecurringView(built) : built;

  const go = (delta: number) => {
    setSelectedDay(null);
    setMonth(firstDayOf(shiftMonth(monthOf(month), delta)));
  };
  function open(item: PaymentItem) {
    const debtId = item.debtId;
    // A personal loan's open payment is paid to its lender right here.
    if (debtId) void actions.openLoan(item, () => router.push({ pathname: '/planning/debts/[id]', params: { id: debtId } }));
    else router.push({ pathname: '/payments/[expenseId]', params: { expenseId: item.expenseId } });
  }

  if (!view) {
    return loading ? (
      <TwView className="items-center py-8">
        <LogoSpinner size={32} accessibilityLabel={t('common.loading')} />
      </TwView>
    ) : null;
  }
  const names = weekdayNames(l.locale);
  const shown = selectedDay
    ? view.payments.filter((p) => p.day === selectedDay)
    : applyPaymentFilters(view.payments, DEFAULT_PAYMENT_FILTERS);

  return (
    <TwView className="gap-3">
      <RecurringCalendar
        month={month}
        events={view.events}
        today={today}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        onPrevious={() => go(-1)}
        onNext={() => go(1)}
        onToday={() => {
          setMonth(today);
          setSelectedDay(today);
        }}
        title={view.periodLabel}
        labels={{
          weekdaysNarrow: names.map((n) => n.slice(0, 1).toUpperCase()),
          previous: t('recurring.calendar.previous.month'),
          next: t('recurring.calendar.next.month'),
          today: t('recurring.calendar.today'),
          eventCount: (count) => t('recurring.calendar.eventCount', { count }),
        }}
      />
      <TwView className="flex-row items-center justify-between gap-2 px-1">
        <Text accessibilityRole="header" weight="bold" className="flex-1 text-base">
          {selectedDay ? td('upcomingDay', { date: fullDate(selectedDay, l.locale) }) : td('upcomingMonth', { period: view.periodLabel })}
        </Text>
        {selectedDay ? <Button variant="ghost" size="sm" label={td('upcomingShowMonth')} onPress={() => setSelectedDay(null)} /> : null}
      </TwView>
      {shown.length === 0 ? (
        <EmptyState icon={CalendarCheck} title={selectedDay ? td('upcomingDayEmpty') : td('upcomingMonthEmpty')} />
      ) : (
        <TwView className="gap-2">
          {shown.map((item) => (
            <PaymentListItem
              key={item.key}
              item={item}
              busy={actions.busyKey === item.key}
              onAction={(action) => actions.run(item, action)}
              onOpen={() => open(item)}
            />
          ))}
        </TwView>
      )}
      {actions.sheets}
    </TwView>
  );
}
