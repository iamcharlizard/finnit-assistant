import * as React from 'react';
import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import { UPCOMING_DAYS, type DashboardView } from '@finnit/core/dashboard/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import { PaymentRow } from '@/components/finance/payment-row';
import { TextLink } from '@/components/finance/text-link';
import { useCollapsedSection } from '@/lib/dashboard/collapsed-sections';
import { readItem, writeItem } from '@/lib/session/storage';
import { UpcomingCalendar } from './upcoming-calendar';

type UpcomingMode = 'list' | 'calendar';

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
  const [collapsed, toggle] = useCollapsedSection('upcoming');
  const [mode, setMode] = React.useState<UpcomingMode>(() => (readItem('upcomingView') === 'calendar' ? 'calendar' : 'list'));
  const choose = (next: UpcomingMode) => {
    setMode(next);
    void writeItem('upcomingView', next === 'calendar' ? 'calendar' : null);
  };
  return (
    <TwView>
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
              <PaymentRow key={row.id} row={row} />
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
