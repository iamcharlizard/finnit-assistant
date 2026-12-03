'use client';

import { useTranslations } from 'next-intl';

import { DailyBalanceChart } from '@/components/accounts/daily-balance-chart';
import type { BalanceTimeline } from '@finnit/core/accounts/balance-history';
import type { DayKey } from '@finnit/core/finance/dates';

/** The account's balance (a card's debt) by day, as one line. */
export function AccountBalanceChart({
  timeline,
  currency,
  onDay,
}: {
  timeline: BalanceTimeline;
  currency: string;
  onDay: (day: DayKey | null) => void;
}) {
  const t = useTranslations();
  return (
    <DailyBalanceChart
      title={t(
        timeline.isCredit
          ? 'accounts.balanceDay.chartTitleDebt'
          : 'accounts.balanceDay.chartTitle',
      )}
      days={timeline.points}
      series={[
        {
          key: 'balance',
          label: t(
            timeline.isCredit
              ? 'accounts.balanceDay.tableDebt'
              : 'accounts.balanceDay.tableBalance',
          ),
          color: 'var(--chart-1)',
          values: timeline.points.map((p) => p.value),
          amounts: timeline.points.map((p) => p.amount),
        },
      ]}
      selectedDay={timeline.day}
      completeFromLabel={timeline.completeFromLabel}
      currency={currency}
      onDay={onDay}
    />
  );
}
