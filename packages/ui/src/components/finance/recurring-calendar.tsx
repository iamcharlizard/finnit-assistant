'use client';

import * as React from 'react';

import { addDaysToDateOnly } from '../../lib/date-only';
import { cn } from '../../lib/utils';
import {
  calendarRange,
  defaultCalendarTitle,
  longDate,
  startOfWeek,
} from './recurring-calendar/calendar-dates';
import { CalendarHeader } from './recurring-calendar/calendar-header';
import { MonthGrid } from './recurring-calendar/month-grid';
import { WeekGrid } from './recurring-calendar/week-grid';
import { RecurringCalendarDayList } from './recurring-calendar-day-list';
import {
  DEFAULT_RECURRING_CALENDAR_LABELS,
  type RecurringCalendarEvent,
  type RecurringCalendarLabels,
  type RecurringCalendarView,
  type RecurringEventStatus,
  type WeekDay,
} from './recurring-calendar-types';

interface RecurringCalendarProps {
  view: RecurringCalendarView;
  onViewChange?: (view: RecurringCalendarView) => void;
  /** Anchor date ('YYYY-MM-DD') that decides the visible month/week/day. */
  date: string;
  /** Highlighted date; defaults to `date`. `null` highlights no day. */
  selectedDate?: string | null;
  /**
   * Called when a day is clicked or reached with the arrow keys. Move `date`
   * along with it if the new day falls outside the visible range.
   */
  onSelectDate?: (date: string) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  onEventClick?: (event: RecurringCalendarEvent) => void;
  /** Today's date ('YYYY-MM-DD'), passed in so server and client agree. */
  today?: string;
  events: RecurringCalendarEvent[];
  /** First column of week/month views (0 = Sunday, 1 = Monday). */
  weekStartsOn?: WeekDay;
  /** Translated texts; anything missing falls back to English. */
  labels?: Partial<RecurringCalendarLabels>;
  /** Override the header title (default composes labels, no Intl). */
  formatTitle?: (
    view: RecurringCalendarView,
    range: { start: string; end: string },
  ) => string;
  className?: string;
}

function RecurringCalendar({
  view,
  onViewChange,
  date,
  selectedDate,
  onSelectDate,
  onPrevious,
  onNext,
  onToday,
  onEventClick,
  today,
  events,
  weekStartsOn = 0,
  labels: labelOverrides,
  formatTitle,
  className,
}: RecurringCalendarProps) {
  const labels = { ...DEFAULT_RECURRING_CALENDAR_LABELS, ...labelOverrides };
  // The day keyboard focus starts from; highlighted unless selectedDate is null.
  const selected = selectedDate ?? date;
  const highlighted = selectedDate === null ? null : selected;
  const titleId = React.useId();
  const gridRef = React.useRef<HTMLDivElement>(null);
  const keyboardMove = React.useRef(false);

  const eventsByDate = React.useMemo(() => {
    const map = new Map<string, RecurringCalendarEvent[]>();
    for (const event of events) {
      const list = map.get(event.date);
      if (list) list.push(event);
      else map.set(event.date, [event]);
    }
    return map;
  }, [events]);

  // After an arrow-key move, focus the newly selected day.
  React.useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)
      ?.focus();
  }, [selected, date]);

  const weekdayOrder = Array.from(
    { length: 7 },
    (_, i) => ((weekStartsOn + i) % 7) as WeekDay,
  );

  const weekStart = startOfWeek(date, weekStartsOn);
  const range = calendarRange(view, date, weekStartsOn);
  const title = formatTitle
    ? formatTitle(view, { start: range.start, end: range.end })
    : defaultCalendarTitle(view, range, labels);

  const dayLabel = (value: string) => {
    const count = eventsByDate.get(value)?.length ?? 0;
    return count > 0
      ? `${longDate(value, labels)}, ${labels.eventCount(count)}`
      : longDate(value, labels);
  };

  const handleGridKeyDown = (event: React.KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: view === 'month' ? -7 : -1,
      ArrowDown: view === 'month' ? 7 : 1,
    };
    let next: string | undefined;
    if (event.key in steps) {
      next = addDaysToDateOnly(selected, steps[event.key]!);
    } else if (event.key === 'Home') {
      next = startOfWeek(selected, weekStartsOn);
    } else if (event.key === 'End') {
      next = addDaysToDateOnly(startOfWeek(selected, weekStartsOn), 6);
    }
    if (!next) return;
    event.preventDefault();
    keyboardMove.current = true;
    onSelectDate?.(next);
  };

  return (
    <section
      data-slot="recurring-calendar"
      aria-labelledby={titleId}
      className={cn(
        'flex flex-col gap-4 rounded-card border border-glass-border bg-surface p-4 sm:p-6',
        className,
      )}
    >
      <CalendarHeader
        title={title}
        titleId={titleId}
        view={view}
        labels={labels}
        onViewChange={onViewChange}
        onPrevious={onPrevious}
        onNext={onNext}
        onToday={onToday}
      />

      {view === 'month' && range.grid ? (
        <MonthGrid
          gridRef={gridRef}
          titleId={titleId}
          onKeyDown={handleGridKeyDown}
          weekdayOrder={weekdayOrder}
          grid={range.grid}
          date={date}
          eventsByDate={eventsByDate}
          highlighted={highlighted}
          selected={selected}
          today={today}
          labels={labels}
          dayLabel={dayLabel}
          onSelectDate={onSelectDate}
        />
      ) : null}

      {view === 'week' ? (
        <WeekGrid
          gridRef={gridRef}
          onKeyDown={handleGridKeyDown}
          weekStart={weekStart}
          eventsByDate={eventsByDate}
          highlighted={highlighted}
          today={today}
          labels={labels}
          dayLabel={dayLabel}
          onSelectDate={onSelectDate}
          onEventClick={onEventClick}
        />
      ) : null}

      {view === 'day' ? (
        <RecurringCalendarDayList
          events={eventsByDate.get(date) ?? []}
          labels={labels}
          onEventClick={onEventClick}
        />
      ) : null}
    </section>
  );
}

export {
  RecurringCalendar,
  type RecurringCalendarEvent,
  type RecurringCalendarLabels,
  type RecurringCalendarProps,
  type RecurringCalendarView,
  type RecurringEventStatus,
};
