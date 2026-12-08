import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import { UPCOMING_DAYS, type DashboardView } from '@finnit/core/dashboard/view';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import { PaymentRow } from '@/components/finance/payment-row';
import { TextLink } from '@/components/finance/text-link';
import { usePaymentActions } from '@/components/recurring/use-payment-actions';
import { useCollapsedSection } from '@/lib/dashboard/collapsed-sections';
import { readItem, writeItem } from '@/lib/session/storage';
import { UpcomingCalendar } from './upcoming-calendar';

type UpcomingMode = 'list' | 'calendar';
type Row = DashboardView['upcoming'][number];

/**
 * "Próximos pagos": what is due in the next days, or the month's calendar
 * (the choice is remembered on the device); the title folds it.
 */
export function DashboardUpcoming({
  rows,
}: {
  rows: DashboardView['upcoming'];
}) {
  const t = useTranslations('dashboard');
  const router = useRouter();
  const actions = usePaymentActions({ today: todayKey() });
  const [collapsed, toggle] = useCollapsedSection('upcoming');
  const [mode, setMode] = React.useState<UpcomingMode>(() => (readItem('upcomingView') === 'calendar' ? 'calendar' : 'list'));
  const choose = (next: UpcomingMode) => {
    setMode(next);
    void writeItem('upcomingView', next === 'calendar' ? 'calendar' : null);
  };
  // As in the calendar: a personal loan's open payment is paid to its
  // lender right here, another loan's opens the loan, the rest their payment.
  function open(row: Row) {
    const debtId = row.debtId;
    const item = { key: row.id, name: row.title, debtId, open: row.open, day: row.day, occurrenceId: row.occurrenceId, accountId: row.accountId };
    if (debtId) void actions.openLoan(item, () => router.push({ pathname: '/planning/debts/[id]', params: { id: debtId } }));
    else router.push({ pathname: '/payments/[expenseId]', params: { expenseId: row.expenseId } });
  }

  return (
    <TwView>
      {actions.sheets}
      <CollapsibleHeading
        title={t('upcoming')}
        collapsed={collapsed}
        onToggle={toggle}
        action={<TextLink href="/payments" label={t('calendarLink')} />}
      />
      <Collapsible open={!collapsed} contentStyle={{ gap: 12 }}>
        <Segmented
          accessibilityLabel={t('upcomingView.label')}
          options={(['list', 'calendar'] as const).map((value) => ({ value, label: t(`upcomingView.${value}`) }))}
          value={mode}
          onValueChange={choose}
        />
        {mode === 'calendar' ? (
          <UpcomingCalendar />
        ) : rows.length > 0 ? (
          <TwView className="gap-2">
            {rows.map((row) => (
              <PaymentRow key={row.id} row={row} onPress={() => open(row)} />
            ))}
          </TwView>
        ) : (
          <EmptyState
            icon={CalendarCheck}
            title={t('noUpcomingTitle')}
            description={t('noUpcomingDescription', {
              days: String(UPCOMING_DAYS),
            })}
          />
        )}
      </Collapsible>
    </TwView>
  );
}
