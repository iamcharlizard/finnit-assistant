import { useTranslations } from 'use-intl';

import { weekdayNames, type DayKey } from '@finnit/core/finance/dates';
import type { RecurringScreenView } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { RecurringCalendar } from '@finnit/ui-native/components/finance/recurring-calendar';
import { TourTarget } from '@finnit/ui-native/components/tour/tour-target';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** The month's calendar of payments, folded under its heading. */
export function PaymentsCalendar({
  view,
  month,
  today,
  selectedDay,
  onSelectDay,
  open,
  onToggle,
  onGoTo,
}: {
  view: RecurringScreenView;
  month: DayKey;
  today: DayKey;
  selectedDay: DayKey | null;
  onSelectDay: (day: DayKey | null) => void;
  open: boolean;
  onToggle: () => void;
  /** Moves to another month (a core href). */
  onGoTo: (href: string) => void;
}) {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const names = weekdayNames(l.locale);

  return (
    <TwView>
      <CollapsibleHeading
        title={open ? view.periodLabel : `${view.periodLabel} · ${tp('calendar.show')}`}
        collapsed={!open}
        onToggle={onToggle}
      />
      <Collapsible open={open}>
        <TourTarget id="calendar">
          <RecurringCalendar
            month={month}
            events={view.events}
            today={today}
            selectedDay={selectedDay}
            onSelectDay={onSelectDay}
            onPrevious={() => onGoTo(view.prevHref)}
            onNext={() => onGoTo(view.nextHref)}
            onToday={() => onGoTo(view.todayHref)}
            title={view.periodLabel}
            labels={{
              weekdaysNarrow: names.map((n) => n.slice(0, 1).toUpperCase()),
              previous: t('recurring.calendar.previous.month'),
              next: t('recurring.calendar.next.month'),
              today: t('recurring.calendar.today'),
              eventCount: (count) => t('recurring.calendar.eventCount', { count }),
            }}
          />
        </TourTarget>
      </Collapsible>
    </TwView>
  );
}
