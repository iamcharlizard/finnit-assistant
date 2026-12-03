'use client';

import * as React from 'react';

import {
  parseMoneyField,
  parsePercentField,
} from '@finnit/core/simulator/form';
import {
  neutralScenario,
  type IncomeMode,
  type MonthlyItem,
  type OneTimeItem,
  type Scenario,
} from '@finnit/core/simulator/scenario';
import type { SimulatorData } from '@finnit/core/simulator/view';

export interface Controls {
  incomeMode: IncomeMode;
  incomeAmountText: string;
  incomePercentText: string;
  extraDebtText: string;
  monthly: MonthlyItem[];
  oneTime: OneTimeItem[];
  months: number;
}

function initialControls(data: SimulatorData): Controls {
  const neutral = neutralScenario(data.baseline);
  return {
    incomeMode: neutral.incomeMode,
    incomeAmountText: String(neutral.incomeAmount),
    incomePercentText: '',
    extraDebtText: '',
    monthly: [],
    oneTime: [],
    months: neutral.months,
  };
}

/**
 * The simulator's controls as typed and the scenario they make. The last
 * valid value of each typed field stays in the scenario while the text is
 * invalid.
 */
export function useScenarioControls(data: SimulatorData) {
  const [controls, setControls] = React.useState(() => initialControls(data));
  const [lastValid, setLastValid] = React.useState(() => ({
    incomeAmount: data.baseline.income,
    incomePercent: 0,
    extraDebt: 0,
  }));

  const income =
    controls.incomeMode === 'amount'
      ? parseMoneyField(controls.incomeAmountText)
      : parsePercentField(controls.incomePercentText);
  const extraDebt = parseMoneyField(controls.extraDebtText, {
    emptyIsZero: true,
  });

  const scenario: Scenario = {
    incomeMode: controls.incomeMode,
    incomeAmount:
      controls.incomeMode === 'amount' && income.ok
        ? income.value
        : lastValid.incomeAmount,
    incomePercent:
      controls.incomeMode === 'percent' && income.ok
        ? income.value
        : lastValid.incomePercent,
    monthly: controls.monthly,
    oneTime: controls.oneTime,
    extraDebtPayment: extraDebt.ok ? extraDebt.value : lastValid.extraDebt,
    months: controls.months,
  };

  function patch(next: Partial<Controls>) {
    setControls((current) => ({ ...current, ...next }));
  }

  function setIncomeText(text: string) {
    if (controls.incomeMode === 'amount') {
      patch({ incomeAmountText: text });
      const parsed = parseMoneyField(text);
      if (parsed.ok)
        setLastValid((v) => ({ ...v, incomeAmount: parsed.value }));
    } else {
      patch({ incomePercentText: text });
      const parsed = parsePercentField(text);
      if (parsed.ok)
        setLastValid((v) => ({ ...v, incomePercent: parsed.value }));
    }
  }

  function setExtraDebtText(text: string) {
    patch({ extraDebtText: text });
    const parsed = parseMoneyField(text, { emptyIsZero: true });
    if (parsed.ok) setLastValid((v) => ({ ...v, extraDebt: parsed.value }));
  }

  function reset() {
    setControls(initialControls(data));
    setLastValid({
      incomeAmount: data.baseline.income,
      incomePercent: 0,
      extraDebt: 0,
    });
  }

  return {
    controls,
    scenario,
    /** Error codes of the typed fields, when invalid. */
    incomeError: income.ok ? undefined : income.error,
    extraDebtError: extraDebt.ok ? undefined : extraDebt.error,
    patch,
    setIncomeText,
    setExtraDebtText,
    reset,
  };
}
