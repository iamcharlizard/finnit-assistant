'use client';

import * as React from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';

import type {
  RecurringCalendarLabels,
  RecurringCalendarView,
} from '../recurring-calendar-types';

interface CalendarHeaderProps {
  title: string;
  titleId: string;
  view: RecurringCalendarView;
  labels: RecurringCalendarLabels;
  onViewChange?: (view: RecurringCalendarView) => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onToday?: () => void;
}

/** Previous/next arrows, the title, "Today" and the day/week/month switch. */
export function CalendarHeader({
  title,
  titleId,
  view,
  labels,
  onViewChange,
  onPrevious,
  onNext,
  onToday,
}: CalendarHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-1">
        <IconButton label={labels.previous} onClick={onPrevious}>
          <ChevronLeftIcon aria-hidden className="size-5" />
        </IconButton>
        <IconButton label={labels.next} onClick={onNext}>
          <ChevronRightIcon aria-hidden className="size-5" />
        </IconButton>
        <h2
          id={titleId}
          aria-live="polite"
          className="ml-1 text-base font-bold text-on-background first-letter:uppercase sm:text-title-lg"
        >
          {title}
        </h2>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToday}
          className="min-h-9 rounded-button border border-outline px-4 text-sm font-medium text-on-background outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {labels.today}
        </button>
        <div
          role="group"
          aria-label={labels.viewSwitcher}
          className="inline-flex rounded-button bg-muted p-1"
        >
          {(['day', 'week', 'month'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => onViewChange?.(option)}
              className="min-h-8 rounded-button px-3 text-sm font-medium text-on-surface-variant outline-none transition-colors hover:text-on-background focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-surface aria-pressed:text-on-background aria-pressed:shadow-sm"
            >
              {labels.views[option]}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex size-11 items-center justify-center rounded-full text-on-background outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {children}
    </button>
  );
}
