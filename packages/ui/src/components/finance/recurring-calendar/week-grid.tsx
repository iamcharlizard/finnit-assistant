'use client';

import * as React from 'react';

import { addDaysToDateOnly } from '../../../lib/date-only';
import { cn } from '../../../lib/utils';
import { RecurringCalendarEventChip } from '../recurring-calendar-event-chip';
import type {
  RecurringCalendarEvent,
  RecurringCalendarLabels,
} from '../recurring-calendar-types';
import { dayParts } from './calendar-dates';

interface WeekGridProps {
  gridRef: React.RefObject<HTMLDivElement | null>;
  onKeyDown: (event: React.KeyboardEvent) => void;
  /** First day of the week ('YYYY-MM-DD'). */
  weekStart: string;
  eventsByDate: Map<string, RecurringCalendarEvent[]>;
  highlighted: string | null;
  today?: string;
  labels: RecurringCalendarLabels;
  dayLabel: (day: string) => string;
  onSelectDate?: (date: string) => void;
  onEventClick?: (event: RecurringCalendarEvent) => void;
}

/** Week view: seven columns (a list on narrow screens) with full chips. */
export function WeekGrid({
  gridRef,
  onKeyDown,
  weekStart,
  eventsByDate,
  highlighted,
  today,
  labels,
  dayLabel,
  onSelectDate,
  onEventClick,
}: WeekGridProps) {
  return (
    <div
      ref={gridRef}
      onKeyDown={onKeyDown}
      className="grid grid-cols-1 gap-2 sm:grid-cols-7"
    >
      {Array.from({ length: 7 }, (_, index) => {
        const day = addDaysToDateOnly(weekStart, index);
        const parts = dayParts(day);
        const dayEvents = eventsByDate.get(day) ?? [];
        const isSelected = day === highlighted;
        const isToday = day === today;
        return (
          <div
            key={day}
            className={cn(
              'flex min-w-0 flex-col gap-2 rounded-chip border border-outline p-2 sm:min-h-40',
              isSelected && 'border-ring',
            )}
          >
            <button
              type="button"
              data-date={day}
              aria-label={dayLabel(day)}
              aria-current={isToday ? 'date' : undefined}
              aria-pressed={isSelected}
              onClick={() => onSelectDate?.(day)}
              className="flex min-h-11 items-center gap-2 rounded-lg px-1 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:flex-col sm:items-start sm:gap-0"
            >
              <span className="text-label-sm font-medium uppercase text-on-surface-variant">
                {labels.weekdaysShort[parts.weekday]}
              </span>
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full text-base font-bold text-on-background',
                  isToday && 'ring-1 ring-ring',
                  isSelected &&
                    'bg-accent-neon text-secondary-foreground ring-0',
                )}
              >
                {parts.day}
              </span>
            </button>
            {dayEvents.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {dayEvents.map((event) => (
                  <li key={event.id}>
                    <RecurringCalendarEventChip
                      event={event}
                      statusLabel={labels.status[event.status]}
                      onClick={onEventClick}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
