'use client';

import { Landmark, Percent, Wallet } from 'lucide-react';

import { DebtInsights } from '@/components/debts/insights/debt-insights';
import { PayoffPlan } from '@/components/debts/payoff-plan';
import { SummaryCard } from '@/components/recurring/summary-card';
import type { DebtsScreenData } from '@/lib/debts/load';
import { useLocalizer } from '@/lib/i18n/client';

const RED = '#ba1a1a';
const TEAL = '#00696e';
const PURPLE = '#6c72cb';

/**
 * "Resumen": what is owed, the minimum payments and the average rate, the
 * charts (card MSI plans included) and the payoff plan.
 */
export function SummaryTab({
  view,
  insights,
  plan,
}: Pick<DebtsScreenData, 'view' | 'insights' | 'plan'>) {
  const { t } = useLocalizer();
  const totals = view.totals;
  // Changes whenever a number the plan depends on does.
  const stamp = view.debts
    .filter((d) => !d.paidOff)
    .map(
      (d) =>
        `${d.id}:${d.debt.remainingBalance}:${d.debt.minPaymentAmount ?? ''}:${d.debt.interestRateAnnual ?? ''}`,
    )
    .join(',');

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          icon={Wallet}
          accent={RED}
          label={t('debts.summary.owed')}
          amount={totals.owed}
          detail={t('debts.summary.owedDetail', {
            count: totals.active,
            paidOff: totals.paidOff,
          })}
        />
        <SummaryCard
          icon={Landmark}
          accent={TEAL}
          label={t('debts.summary.minimums')}
          amount={totals.minimums}
          detail={t('debts.summary.minimumsDetail')}
        />
        <SummaryCard
          icon={Percent}
          accent={PURPLE}
          label={t('debts.summary.rate')}
          amount={totals.weightedRate ?? '—'}
          detail={
            totals.weightedRate === null
              ? t('debts.summary.rateUnknown')
              : totals.withoutRate > 0
                ? t('debts.summary.rateMissing', {
                    count: totals.withoutRate,
                  })
                : t('debts.summary.rateDetail')
          }
        />
      </div>

      <DebtInsights data={insights} today={view.today} />

      <PayoffPlan
        debtIds={view.activeIds}
        stamp={stamp}
        initial={plan}
        today={view.today}
      />
    </>
  );
}
