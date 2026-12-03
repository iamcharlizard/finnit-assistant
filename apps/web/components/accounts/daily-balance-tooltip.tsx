'use client';

import { useTranslations } from 'next-intl';

import type { ChartDay } from '@finnit/core/accounts/balance-history';
import type { ChartSeries } from './daily-balance-lines';

/** The day under the pointer: its date and each series' amount. */
export function DailyBalanceTooltip({
  day,
  series,
  index,
  x,
}: {
  day: ChartDay;
  series: ChartSeries[];
  index: number;
  x: number;
}) {
  const t = useTranslations('accounts.balanceDay');
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-1 z-10 flex w-max max-w-[15rem] flex-col gap-0.5 rounded-input border border-outline bg-popover px-3 py-2 text-xs shadow-md"
      style={
        x > 50
          ? { right: `${100 - x}%`, marginRight: 8 }
          : { left: `${x}%`, marginLeft: 8 }
      }
    >
      <span className="font-bold text-on-background">{day.title}</span>
      {series.map((s) => (
        <span key={s.key} className="text-on-surface-variant">
          {series.length > 1 ? `${s.label}: ` : null}
          <span className="font-medium text-on-background tabular-nums">
            {s.amounts[index]}
          </span>
        </span>
      ))}
      {day.complete ? null : (
        <span className="text-on-surface-variant">{t('incompleteShort')}</span>
      )}
    </div>
  );
}
