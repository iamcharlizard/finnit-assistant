'use client';

import * as React from 'react';

import type { RecurringCalendarLabels } from '@finnit/ui/components/finance/recurring-calendar';

import { monthNames, weekdayNames } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import type { RecurringScreenView } from '@finnit/core/recurring/view';

/** The payments calendar's labels in the user's language. */
export function useCalendarLabels(
  view: RecurringScreenView['view'],
): Partial<RecurringCalendarLabels> {
  const { t, locale } = useLocalizer();
  return React.useMemo<Partial<RecurringCalendarLabels>>(() => {
    const weekdays = weekdayNames(locale);
    return {
      views: {
        day: t('recurring.calendar.views.day'),
        week: t('recurring.calendar.views.week'),
        month: t('recurring.calendar.views.month'),
      },
      viewSwitcher: t('recurring.calendar.viewSwitcher'),
      today: t('recurring.calendar.today'),
      previous: t(`recurring.calendar.previous.${view}`),
      next: t(`recurring.calendar.next.${view}`),
      months: monthNames(locale),
      weekdays,
      weekdaysShort: weekdays.map((w) => w.slice(0, 3)),
      weekdaysNarrow: weekdays.map((w) => w.charAt(0).toUpperCase()),
      status: {
        upcoming: t('recurring.status.upcoming'),
        paid: t('recurring.status.paid'),
        skipped: t('recurring.status.skipped'),
        missed: t('recurring.status.overdue'),
        reminder: t('recurring.status.reminder'),
      },
      more: (count) => t('recurring.calendar.more', { count }),
      eventCount: (count) => t('recurring.calendar.eventCount', { count }),
      noEvents: t('recurring.calendar.noEvents'),
    };
  }, [t, locale, view]);
}
