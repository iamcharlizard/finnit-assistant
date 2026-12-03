'use client';

import { Info } from 'lucide-react';

import { formatMoney } from '@finnit/core/finance/money';
import { compactAmount } from '@finnit/core/simulator/chart';
import type { SimulationResult } from '@finnit/core/simulator/scenario';
import {
  monthAxisLabels,
  projectionMonthLabel,
  type ResultView,
  type SimulatorData,
} from '@finnit/core/simulator/view';
import { useLocalizer } from '@/lib/i18n/client';
import { BalanceChart } from './balance-chart';
import { BalanceTable } from './balance-table';
import { ResultStats } from './result-stats';

/**
 * The simulator's results: the stats, the balance chart "Hoy" against the
 * scenario with its month-by-month table, and the disclaimer.
 */
export function ResultsPanel({
  data,
  result,
  view,
}: {
  data: SimulatorData;
  result: SimulationResult;
  view: ResultView;
}) {
  const l = useLocalizer();
  const { t, locale } = l;
  const money = (amount: number) => formatMoney(amount, data.currency, locale);
  const whole = (amount: number) =>
    formatMoney(amount, data.currency, locale, { wholeUnits: true });
  const labels = monthAxisLabels(data.startMonth, result.months, l);
  const monthTitle = (index: number) =>
    index === 0
      ? t('simulator.chart.today')
      : projectionMonthLabel(data.startMonth, index, locale);

  const rows = result.baseline.map((value, i) => ({
    key: i,
    month: monthTitle(i),
    baseline: money(value),
    scenario: money(result.scenario[i]!),
    difference: formatMoney(
      result.scenario[i]! - value,
      data.currency,
      locale,
      {
        sign: 'always',
      },
    ),
  }));

  return (
    <section
      aria-labelledby="simulator-results"
      className="order-first flex min-w-0 flex-col gap-4 @3xl:order-last @3xl:self-start"
    >
      <h2 id="simulator-results" className="sr-only">
        {t('simulator.results.title')}
      </h2>
      <ResultStats result={view} />
      <div className="flex flex-col gap-3 rounded-card border border-glass-border bg-glass p-4 backdrop-blur-md">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-bold text-on-background">
            {t('simulator.chart.title')}
          </h3>
          <p className="text-xs text-on-surface-variant">
            {t('simulator.chart.net', {
              baseline: view.baselineNet,
              scenario: view.scenarioNet,
            })}
          </p>
        </div>
        <BalanceChart
          labels={labels}
          baseline={result.baseline}
          scenario={result.scenario}
          formatValue={money}
          formatAxis={(value) => compactAmount(value, whole)}
          monthTitle={monthTitle}
        />
        <BalanceTable rows={rows} />
      </div>
      <p className="flex gap-2 px-1 text-xs text-on-surface-variant">
        <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        {t('simulator.disclaimer')}
      </p>
    </section>
  );
}
