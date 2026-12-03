'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { ChartTooltip } from '@/components/debts/insights/chart-tooltip';
import type { LoanOutstanding } from '@finnit/core/debts/detail-view';

/** Principal, interest, VAT and fees left, as one stacked bar + legend. */
export function OutstandingBar({
  outstanding,
}: {
  outstanding: LoanOutstanding;
}) {
  const t = useTranslations('debts.detail.summary');
  const [active, setActive] = React.useState<string | null>(null);
  const part = outstanding.parts.find((p) => p.key === active);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        {part ? (
          <ChartTooltip
            title={t(`parts.${part.key}`)}
            rows={[
              {
                key: 'amount',
                label: t('share', { percent: Math.round(part.percent) }),
                value: part.amountLabel,
                color: part.color,
              },
            ]}
            className="left-1/2 -translate-x-1/2"
          />
        ) : null}
        <div
          role="img"
          aria-label={outstanding.parts
            .map((p) => `${t(`parts.${p.key}`)} ${p.amountLabel}`)
            .join(', ')}
          className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full"
        >
          {outstanding.parts.map((p) => (
            <div
              key={p.key}
              className="h-full first:rounded-l-full last:rounded-r-full"
              style={{
                width: `${Math.max(1, p.percent)}%`,
                background: p.color,
              }}
              onMouseEnter={() => setActive(p.key)}
              onMouseLeave={() => setActive(null)}
            />
          ))}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
        {outstanding.parts.map((p) => (
          <div
            key={p.key}
            tabIndex={0}
            onFocus={() => setActive(p.key)}
            onBlur={() => setActive(null)}
            onMouseEnter={() => setActive(p.key)}
            onMouseLeave={() => setActive(null)}
            className="flex flex-col rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <dt className="flex items-center gap-2 text-xs text-on-surface-variant">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: p.color }}
              />
              {t(`parts.${p.key}`)}
            </dt>
            <dd className="font-medium text-on-background tabular-nums">
              {p.amountLabel}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
