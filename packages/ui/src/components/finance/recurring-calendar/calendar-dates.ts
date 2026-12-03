import {
  addDaysToDateOnly,
  parseDateOnly,
  toDateOnly,
} from '../../../lib/date-only';
import type {
  RecurringCalendarLabels,
  RecurringCalendarView,
  WeekDay,
} from '../recurring-calendar-types';

export interface CalendarRange {
  start: string;
  end: string;
  /** Weeks of the month view (each 7 'YYYY-MM-DD' days). */
  grid?: string[][];
}

export function startOfWeek(value: string, weekStartsOn: WeekDay): string {
  const date = parseDateOnly(value)!;
  const diff = (date.getDay() - weekStartsOn + 7) % 7;
  return addDaysToDateOnly(value, -diff);
}

export function monthGrid(value: string, weekStartsOn: WeekDay): string[][] {
  const anchor = parseDateOnly(value)!;
  const first = toDateOnly(
    new Date(anchor.getFullYear(), anchor.getMonth(), 1),
  );
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const lastValue = toDateOnly(last);
  const weeks: string[][] = [];
  let cursor = startOfWeek(first, weekStartsOn);
  while (weeks.length === 0 || cursor <= lastValue) {
    const week: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      week.push(cursor);
      cursor = addDaysToDateOnly(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

export function dayParts(value: string) {
  const date = parseDateOnly(value)!;
  return {
    year: date.getFullYear(),
    month: date.getMonth(),
    day: date.getDate(),
    weekday: date.getDay(),
  };
}

/** The days a view shows around `date`. */
export function calendarRange(
  view: RecurringCalendarView,
  date: string,
  weekStartsOn: WeekDay,
): CalendarRange {
  if (view === 'day') return { start: date, end: date };
  if (view === 'week') {
    const weekStart = startOfWeek(date, weekStartsOn);
    return { start: weekStart, end: addDaysToDateOnly(weekStart, 6) };
  }
  const anchor = parseDateOnly(date)!;
  return {
    start: toDateOnly(new Date(anchor.getFullYear(), anchor.getMonth(), 1)),
    end: toDateOnly(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)),
    grid: monthGrid(date, weekStartsOn),
  };
}

/** "Monday 3 March 2026", composed from labels (no Intl). */
export function longDate(
  value: string,
  labels: RecurringCalendarLabels,
): string {
  const p = dayParts(value);
  return `${labels.weekdays[p.weekday]} ${p.day} ${labels.months[p.month]} ${p.year}`;
}

/** The header title when the caller gives no `formatTitle`. */
export function defaultCalendarTitle(
  view: RecurringCalendarView,
  range: CalendarRange,
  labels: RecurringCalendarLabels,
): string {
  const s = dayParts(range.start);
  const e = dayParts(range.end);
  if (view === 'month') return `${labels.months[s.month]} ${s.year}`;
  if (view === 'day') return longDate(range.start, labels);
  if (s.month === e.month) {
    return `${s.day}–${e.day} ${labels.months[s.month]} ${s.year}`;
  }
  return `${s.day} ${labels.months[s.month]} – ${e.day} ${labels.months[e.month]} ${e.year}`;
}
