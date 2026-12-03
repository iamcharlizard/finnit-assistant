'use client';

import * as React from 'react';

import { cn } from '../../../lib/utils';
import { RecurringCalendarEventChip } from '../recurring-calendar-event-chip';
import {
  DEFAULT_ACCENT,
  type RecurringCalendarEvent,
  type RecurringCalendarLabels,
  type WeekDay,
} from '../recurring-calendar-types';
import { dayParts } from './calendar-dates';

interface MonthGridProps {
  gridRef: React.RefObject<HTMLDivElement | null>;
  titleId: string;
  onKeyDown: (event: React.KeyboardEvent) => void;
  weekdayOrder: WeekDay[];
  /** Weeks of 7 'YYYY-MM-DD' days. */
  grid: string[][];
  /** Anchor date: days of other months are dimmed. */
  date: string;
  eventsByDate: Map<string, RecurringCalendarEvent[]>;
  highlighted: string | null;
  /** The day that takes keyboard focus. */
  selected: string;
  today?: string;
  labels: RecurringCalendarLabels;
  dayLabel: (day: string) => string;
  onSelectDate?: (date: string) => void;
}

/** Month view: a grid of days with dots (narrow) or chips (wider). */
export function MonthGrid({
  gridRef,
  titleId,
  onKeyDown,
  weekdayOrder,
  grid,
  date,
  eventsByDate,
  highlighted,
  selected,
  today,
  labels,
  dayLabel,
  onSelectDate,
}: MonthGridProps) {
  const month = dayParts(date).month;
  return (
    <div
      ref={gridRef}
      role="grid"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      className="flex flex-col"
    >
      <div role="row" className="grid grid-cols-7">
        {weekdayOrder.map((weekday) => (
          <div
            key={weekday}
            role="columnheader"
            aria-label={labels.weekdays[weekday]}
            className="pb-2 text-center text-label-sm font-medium uppercase text-on-surface-variant"
          >
            <span aria-hidden className="sm:hidden">
              {labels.weekdaysNarrow[weekday]}
            </span>
            <span aria-hidden className="hidden sm:inline">
              {labels.weekdaysShort[weekday]}
            </span>
          </div>
        ))}
      </div>
      {grid.map((week) => (
        <div
          key={week[0]}
          role="row"
          className="grid grid-cols-7 border-t border-outline"
        >
          {week.map((day) => (
            <MonthDay
              key={day}
              day={day}
              outside={dayParts(day).month !== month}
              events={eventsByDate.get(day) ?? []}
              isSelected={day === highlighted}
              isToday={day === today}
              focusable={day === selected}
              label={dayLabel(day)}
              moreLabel={labels.more}
              onSelect={() => onSelectDate?.(day)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function MonthDay({
  day,
  outside,
  events,
  isSelected,
  isToday,
  focusable,
  label,
  moreLabel,
  onSelect,
}: {
  day: string;
  outside: boolean;
  events: RecurringCalendarEvent[];
  isSelected: boolean;
  isToday: boolean;
  focusable: boolean;
  label: string;
  moreLabel: (count: number) => string;
  onSelect: () => void;
}) {
  const visible = events.slice(0, 3);
  const hidden = events.length - visible.length;
  return (
    <div role="gridcell" aria-selected={isSelected}>
      <button
        type="button"
        data-date={day}
        tabIndex={focusable ? 0 : -1}
        aria-label={label}
        aria-current={isToday ? 'date' : undefined}
        onClick={onSelect}
        className={cn(
          'flex min-h-14 w-full flex-col items-center gap-1 rounded-chip p-1 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-28 sm:items-stretch sm:p-1.5',
          isSelected && 'bg-accent',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'flex size-7 items-center justify-center rounded-full text-sm',
            outside ? 'text-on-surface-variant' : 'text-on-background',
            isToday && 'font-bold ring-1 ring-ring',
            isSelected &&
              'bg-accent-neon font-bold text-secondary-foreground ring-0',
          )}
        >
          {dayParts(day).day}
        </span>
        {/* Narrow screens: dots. */}
        {events.length > 0 ? (
          <span aria-hidden className="flex items-center gap-0.5 sm:hidden">
            {visible.map((event) => (
              <span
                key={event.id}
                className="size-1.5 rounded-full"
                style={{ backgroundColor: event.color ?? DEFAULT_ACCENT }}
              />
            ))}
            {hidden > 0 ? (
              <span className="text-[10px] leading-none text-on-surface-variant">
                +
              </span>
            ) : null}
          </span>
        ) : null}
        {/* Wider screens: chips. */}
        <span aria-hidden className="hidden flex-col gap-0.5 sm:flex">
          {visible.map((event) => (
            <RecurringCalendarEventChip key={event.id} event={event} compact />
          ))}
          {hidden > 0 ? (
            <span className="px-1 text-[11px] font-medium text-on-surface-variant">
              {moreLabel(hidden)}
            </span>
          ) : null}
        </span>
      </button>
    </div>
  );
}
