'use client';

import { RotateCcw } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import { PageHeader } from '@/components/page-header';
import { formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';
import {
  clampMonths,
  isNeutral,
  simulate,
} from '@finnit/core/simulator/scenario';
import {
  describeResult,
  projectionMonthLabel,
  type SimulatorData,
} from '@finnit/core/simulator/view';
import { BaselineCard } from './baseline-card';
import { ExtraDebtControl } from './extra-debt-control';
import { IncomeControl } from './income-control';
import { MonthlyItemsControl } from './monthly-items-control';
import { MonthsControl } from './months-control';
import { OneTimeControl } from './one-time-control';
import { ResultsPanel } from './results-panel';
import { useScenarioControls } from './use-scenario-controls';

/**
 * "Simulador ¿Y si…?": the user's real starting point ("Hoy") against a
 * scenario built with the controls, month by month. Nothing is saved.
 */
export function SimulatorScreen({ data }: { data: SimulatorData }) {
  const l = useLocalizer();
  const { t, locale } = l;
  const {
    controls,
    scenario,
    incomeError,
    extraDebtError,
    patch,
    setIncomeText,
    setExtraDebtText,
    reset,
  } = useScenarioControls(data);

  const result = simulate(data.baseline, scenario);
  const view = describeResult(result, data, l);
  const money = (amount: number) => formatMoney(amount, data.currency, locale);
  const neutral = isNeutral(data.baseline, scenario);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('simulator.title')}
        subtitle={t('simulator.subtitle')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={reset}
            disabled={neutral}
          >
            <RotateCcw aria-hidden /> {t('simulator.reset')}
          </Button>
        }
      />

      <BaselineCard
        balance={money(data.baseline.balance)}
        income={money(data.baseline.income)}
        expenses={money(data.baseline.expenses)}
        net={formatMoney(result.baselineNet, data.currency, locale, {
          sign: 'always',
        })}
        monthsOfData={data.monthsOfData}
        hasData={data.hasData}
      />

      <div className="grid gap-6 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <MonthsControl
            months={controls.months}
            onChange={(months) => patch({ months: clampMonths(months) })}
          />
          <IncomeControl
            mode={controls.incomeMode}
            amountText={controls.incomeAmountText}
            percentText={controls.incomePercentText}
            error={
              incomeError ? t(`simulator.validation.${incomeError}`) : undefined
            }
            result={money(result.scenarioIncome)}
            onModeChange={(incomeMode) => patch({ incomeMode })}
            onAmountChange={setIncomeText}
            onPercentChange={setIncomeText}
          />
          <MonthlyItemsControl
            items={controls.monthly}
            formatAmount={money}
            onAdd={(item) => patch({ monthly: [...controls.monthly, item] })}
            onRemove={(id) =>
              patch({ monthly: controls.monthly.filter((i) => i.id !== id) })
            }
          />
          <OneTimeControl
            items={controls.oneTime}
            months={result.months}
            monthLabel={(month) =>
              projectionMonthLabel(data.startMonth, month, locale)
            }
            formatAmount={money}
            onAdd={(item) => patch({ oneTime: [...controls.oneTime, item] })}
            onRemove={(id) =>
              patch({ oneTime: controls.oneTime.filter((i) => i.id !== id) })
            }
          />
          <ExtraDebtControl
            text={controls.extraDebtText}
            error={
              extraDebtError
                ? t(`simulator.validation.${extraDebtError}`)
                : undefined
            }
            onChange={setExtraDebtText}
          />
        </div>

        <ResultsPanel data={data} result={result} view={view} />
      </div>
    </div>
  );
}
