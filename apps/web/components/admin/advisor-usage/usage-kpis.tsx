'use client';

import { useTranslations } from 'next-intl';

import {
  formatCount,
  type AdvisorUsageTotals,
} from '@/lib/admin/advisor-usage';

interface Kpi {
  key: string;
  label: string;
  value: string;
  caption?: string;
  alert?: boolean;
}

/** The month's figures: messages, calls, tokens in / out and errors. */
export function UsageKpis({ totals }: { totals: AdvisorUsageTotals }) {
  const t = useTranslations('admin.ai.usage');
  const errorRate =
    totals.calls > 0
      ? String(Math.round((totals.errors / totals.calls) * 1000) / 10)
      : null;
  const kpis: Kpi[] = [
    {
      key: 'messages',
      label: t('messages'),
      value: formatCount(totals.messages),
    },
    {
      key: 'calls',
      label: t('calls'),
      value: formatCount(totals.calls),
      caption:
        totals.averageLatencyMs !== null
          ? t('latency', { ms: formatCount(totals.averageLatencyMs) })
          : undefined,
    },
    {
      key: 'input',
      label: t('inputTokens'),
      value: formatCount(totals.inputTokens),
      caption: totals.cachedTokens
        ? t('cached', { count: formatCount(totals.cachedTokens) })
        : undefined,
    },
    {
      key: 'output',
      label: t('outputTokens'),
      value: formatCount(totals.outputTokens),
    },
    {
      key: 'errors',
      label: t('errors'),
      value: formatCount(totals.errors),
      caption: errorRate ? t('errorRate', { percent: errorRate }) : undefined,
      alert: totals.errors > 0,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-5">
      {kpis.map((kpi) => (
        <div
          key={kpi.key}
          className="flex min-w-0 flex-col gap-1 rounded-xl bg-track p-3"
        >
          <dt className="truncate text-[13px] text-on-surface-variant">
            {kpi.label}
          </dt>
          <dd
            className={
              kpi.alert
                ? 'truncate text-xl font-bold text-expense tabular-nums'
                : 'truncate text-xl font-bold text-on-background tabular-nums'
            }
          >
            {kpi.value}
          </dd>
          {kpi.caption ? (
            <dd className="truncate text-xs text-on-surface-variant">
              {kpi.caption}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
