'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { CalendarCheck } from 'lucide-react';

import { SectionHeading } from '@finnit/ui/components/ui/section-heading';
import { cn } from '@finnit/ui/lib/utils';

import { UPCOMING_DAYS, type DashboardView } from '@finnit/core/dashboard/view';
import { EmptyState } from '@/components/finance/empty-state';
import { PaymentRow } from '@/components/finance/payment-row';
import { UpcomingCalendar } from './upcoming-calendar';

type Mode = 'list' | 'calendar';
const KEY = 'finnit-upcoming-view';
const CHANGED = 'finnit-upcoming-view-changed';

/** The choice is kept in this browser (the server renders the list). */
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(CHANGED, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(CHANGED, callback);
  };
}
const readMode = (): Mode =>
  window.localStorage.getItem(KEY) === 'calendar' ? 'calendar' : 'list';

/**
 * "Próximos pagos" on Inicio: what is due in the next days, or the month's
 * calendar with every payment (recurring and loans').
 */
export function DashboardUpcoming({
  rows,
  linkClass,
}: {
  rows: DashboardView['upcoming'];
  linkClass: string;
}) {
  const t = useTranslations('dashboard');
  const mode = React.useSyncExternalStore(subscribe, readMode, () => 'list');
  const choose = (next: Mode) => {
    if (next === 'calendar') window.localStorage.setItem(KEY, next);
    else window.localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CHANGED));
  };

  return (
    <>
      <SectionHeading
        title={t('upcoming')}
        action={
          <Link href="/payments" className={linkClass}>
            {t('calendarLink')}
          </Link>
        }
      />
      <div
        role="group"
        aria-label={t('upcomingView.label')}
        className="mb-3 grid grid-cols-2 gap-1 rounded-full border border-outline p-1"
      >
        {(['list', 'calendar'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => choose(value)}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
              mode === value
                ? 'bg-brand/10 font-semibold text-on-background'
                : 'text-on-surface-variant hover:bg-accent',
            )}
          >
            {t(`upcomingView.${value}`)}
          </button>
        ))}
      </div>
      {mode === 'calendar' ? (
        <UpcomingCalendar />
      ) : rows.length > 0 ? (
        <div className="grid gap-2 @3xl:grid-cols-2 @6xl:grid-cols-1">
          {rows.map((row) => (
            <PaymentRow key={row.id} row={row} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={CalendarCheck}
          title={t('noUpcomingTitle')}
          description={t('noUpcomingDescription', {
            days: String(UPCOMING_DAYS),
          })}
        />
      )}
    </>
  );
}
