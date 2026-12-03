'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Card } from '@finnit/ui/components/ui/card';
import { cn } from '@finnit/ui/lib/utils';

import { ChartTable } from '@/components/debts/insights/chart-table';
import type { ChartDay } from '@finnit/core/accounts/balance-history';
import type { DayKey } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import {
  chartGeometry,
  compactAmount,
  indexAt,
  labeledIndexes,
} from '@finnit/core/simulator/chart';
import {
  DailyBalanceLines,
  DailyBalanceMarkers,
  type ChartSeries,
} from './daily-balance-lines';
import { DailyBalanceTooltip } from './daily-balance-tooltip';

export type { ChartSeries } from './daily-balance-lines';

/**
 * Balances at the end of each day, one line per series on one scale (two
 * or more get a legend). Hover, touch or the arrow keys show a day;
 * clicking or Enter opens it. Days before the history can be trusted are
 * shaded; the chosen day is marked.
 */
export function DailyBalanceChart({
  title,
  days,
  series,
  selectedDay,
  completeFromLabel,
  currency,
  onDay,
}: {
  title: string;
  /** Oldest first. */
  days: ChartDay[];
  series: ChartSeries[];
  selectedDay: DayKey;
  completeFromLabel: string | null;
  currency: string;
  onDay: (day: DayKey) => void;
}) {
  const t = useTranslations('accounts.balanceDay');
  const locale = useLocale();
  const plotRef = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState<number | null>(null);
  const geometry = React.useMemo(
    () => chartGeometry(series.map((s) => s.values)),
    [series],
  );
  const count = days.length;
  const shown = labeledIndexes(count, 7);
  const shownNarrow = new Set(labeledIndexes(count, 4));
  const selected = days.findIndex((d) => d.day === selectedDay);
  const index = active !== null && active < count ? active : null;
  const firstComplete = days.findIndex((d) => d.complete);
  const shadeTo =
    firstComplete === -1
      ? 100
      : firstComplete === 0
        ? 0
        : geometry.xs[firstComplete]!;
  const formatAxis = (value: number) =>
    compactAmount(value, (amount) =>
      formatMoney(amount, currency, locale, { wholeUnits: true }),
    );

  function pointAt(clientX: number) {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const i = indexAt((clientX - box.left) / box.width, count);
    setActive(i);
    return i;
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      setActive((current) =>
        Math.min(
          count - 1,
          Math.max(0, (current ?? (selected >= 0 ? selected : count)) + delta),
        ),
      );
    } else if (event.key === 'Enter' && index !== null) {
      onDay(days[index]!.day);
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  }

  if (count < 2 || series.length === 0) return null;
  const x = index !== null ? geometry.xs[index]! : 0;
  const selectedX = selected >= 0 ? geometry.xs[selected]! : null;

  return (
    <Card className="gap-3 rounded-[20px] p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-bold text-on-background">{title}</h3>
          <p className="text-xs text-on-surface-variant">{t('chartHint')}</p>
        </div>
        {series.length > 1 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant">
            {series.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <svg aria-hidden width="18" height="4">
                  <line
                    x1="0"
                    y1="2"
                    x2="18"
                    y2="2"
                    stroke={s.color}
                    strokeWidth="2"
                  />
                </svg>
                {s.label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="flex gap-2">
        <div aria-hidden className="relative h-44 w-12 shrink-0">
          {geometry.ticks.map((tick) => (
            <span
              key={tick.y}
              className="absolute right-0 -translate-y-1/2 text-[10px] text-on-surface-variant tabular-nums"
              style={{ top: `${tick.y}%` }}
            >
              {formatAxis(tick.value)}
            </span>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div
            ref={plotRef}
            role="group"
            tabIndex={0}
            aria-label={t('chartLabel')}
            onPointerMove={(e) => pointAt(e.clientX)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
            onClick={(e) => {
              const i = pointAt(e.clientX);
              if (i !== null) onDay(days[i]!.day);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
            className="relative h-44 cursor-pointer touch-pan-y rounded-input outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <DailyBalanceLines
              geometry={geometry}
              series={series}
              shadeTo={shadeTo}
              selectedX={selectedX}
              activeX={index !== null ? x : null}
            />
            {selected >= 0 && selectedX !== null ? (
              <DailyBalanceMarkers
                geometry={geometry}
                series={series}
                index={selected}
                x={selectedX}
                selected
              />
            ) : null}
            {index !== null ? (
              <>
                <DailyBalanceMarkers
                  geometry={geometry}
                  series={series}
                  index={index}
                  x={x}
                />
                <DailyBalanceTooltip
                  day={days[index]!}
                  series={series}
                  index={index}
                  x={x}
                />
              </>
            ) : null}
          </div>

          <div aria-hidden className="relative h-4">
            {shown.map((i) => (
              <span
                key={i}
                className={cn(
                  'absolute top-0 text-[10px] whitespace-nowrap text-on-surface-variant',
                  !shownNarrow.has(i) && 'hidden sm:block',
                )}
                style={{
                  left: `${geometry.xs[i]}%`,
                  transform:
                    i === 0
                      ? 'none'
                      : i === count - 1
                        ? 'translateX(-100%)'
                        : 'translateX(-50%)',
                }}
              >
                {days[i]!.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {completeFromLabel ? (
        <p className="text-xs text-on-surface-variant">
          {t('completeFrom', { date: completeFromLabel })}
        </p>
      ) : null}

      <ChartTable
        summary={t('table')}
        columns={[t('tableDay'), ...series.map((s) => s.label)]}
        rows={[...days].reverse().map((d, r) => {
          const i = days.length - 1 - r;
          return {
            key: d.day,
            cells: [
              d.complete ? d.title : `${d.title} · ${t('incompleteShort')}`,
              ...series.map((s) => s.amounts[i]!),
            ],
          };
        })}
      />
    </Card>
  );
}
