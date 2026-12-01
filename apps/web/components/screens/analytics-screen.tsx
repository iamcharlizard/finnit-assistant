'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChartLine } from 'lucide-react';

import { AnalyticsHeroCard } from '@finnit/ui/components/finance/analytics-hero-card';
import { FinancialHealthChart } from '@finnit/ui/components/finance/financial-health-chart';
import { SectionHeading } from '@finnit/ui/components/ui/section-heading';

import { CashFlowProjection } from '@/components/analytics/cash-flow-projection';
import { CategoryBreakdown } from '@/components/analytics/category-breakdown';
import { IncomeExpenseTrend } from '@/components/analytics/income-expense-trend';
import { EmptyState } from '@/components/finance/empty-state';
import { MonthSwitcher } from '@/components/finance/month-switcher';
import { RecurringAnalytics } from '@/components/recurring/analytics/recurring-analytics';
import type { RecurringAnalyticsData } from '@/lib/recurring/load';
import type { AnalyticsView } from '@finnit/core/analytics/view';

export function AnalyticsScreen({
  view,
  recurring,
}: {
  view: AnalyticsView;
  /** "Pagos recurrentes" (moved here from the payments screen). */
  recurring: RecurringAnalyticsData;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [, startTransition] = React.useTransition();
  if (view.isEmpty) {
    return (
      <EmptyState
        icon={ChartLine}
        title={t('analytics.emptyTitle')}
        description={t('analytics.emptyDescription')}
        action={{
          href: '/accounts?add=bank',
          label: t('common.connectBank'),
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <MonthSwitcher {...view.month} />

      <div className="grid gap-4 @2xl:grid-cols-2 @3xl:grid-cols-3">
        <AnalyticsHeroCard
          label={t('analytics.monthSpending')}
          amount={view.spending.amount}
          trendPercent={view.spending.trendPercent ?? undefined}
          trendDown={view.spending.trendDown}
          sparkBars={view.spending.bars}
          trendDownLabel={t('ui.trend.down')}
          trendUpLabel={t('ui.trend.up')}
          className="@2xl:col-span-2 @3xl:col-span-1"
        />
        {view.savings ? (
          <FinancialHealthChart
            label={t('analytics.savingsRate')}
            percentage={view.savings.percentage}
            rating={view.savings.rating}
            caption={view.savings.caption}
          />
        ) : (
          <section className="flex flex-col justify-center rounded-2xl border border-glass-border bg-glass p-5 text-center backdrop-blur-md">
            <h3 className="mb-2 text-[15px] font-medium text-on-surface-variant">
              {t('analytics.savingsRate')}
            </h3>
            <p className="text-sm text-on-surface-variant">
              {t('analytics.noIncome')}
            </p>
          </section>
        )}
        <IncomeExpenseTrend months={view.trend} />
      </div>

      <div className="grid gap-6 @3xl:grid-cols-2">
        <section className="min-w-0">
          <SectionHeading title={t('analytics.byCategory')} />
          <CategoryBreakdown categories={view.categories} />
        </section>

        <section className="min-w-0">
          <SectionHeading title={t('analytics.cashFlow')} />
          <CashFlowProjection points={view.projection} />
        </section>
      </div>

      <section className="min-w-0">
        <SectionHeading title={t('payments.analyticsTitle')} />
        <RecurringAnalytics
          analytics={recurring.analytics}
          answers={recurring.essentialAnswers}
          onChanged={() => startTransition(() => router.refresh())}
        />
      </section>
    </div>
  );
}
