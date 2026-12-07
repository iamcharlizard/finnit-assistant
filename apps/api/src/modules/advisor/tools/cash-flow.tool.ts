import { cents } from '@finnit/rules/advisor-math';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import {
  ADVISOR_METRIC_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
} from '../labels';
import {
  excludedNote,
  healthReport,
  key,
  money,
  percent,
  text,
} from './common';
import { oneOf } from './input';
import { countedMovements, PERIODS, periodMonths } from './movements';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function cashFlowTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_cash_flow',
    description:
      "Income, expenses, net and savings rate for a period (primary currency), month by month, plus the user's 6-month monthly averages. For this_month it also compares with the same days of last month.",
    parameters: objectSchema(
      { period: { type: 'string', enum: [...PERIODS] } },
      ['period'],
    ),
    async run(ctx, input) {
      const period = oneOf(input, 'period', PERIODS, 'this_month');
      const report = await healthReport(ctx, deps);
      const { baseline } = report.inputs;
      const currency = baseline.currency;
      const months = periodMonths(ctx.today, period);
      const lastMonth = monthBefore(months[0]);
      const rows = await countedMovements(
        deps,
        ctx,
        currency,
        period === 'this_month' ? lastMonth : months[0],
        months[months.length - 1],
      );
      const sum = (
        type: 'income' | 'expense',
        match: (m: string, d: string) => boolean,
      ) =>
        cents(
          rows
            .filter((r) => r.type === type && match(r.month, r.day))
            .reduce((s, r) => s + r.amount, 0),
        );
      const inPeriod = (m: string) => months.includes(m);
      const income = sum('income', inPeriod);
      const expenses = sum('expense', inPeriod);
      const net = cents(income - expenses);
      const rate = income > 0 ? (net / income) * 100 : null;

      const data: Record<string, unknown> = {
        period,
        currency,
        income: ctx.facts.money(income, currency),
        expenses: ctx.facts.money(expenses, currency),
        net: ctx.facts.money(net, currency),
        savingsRate: rate === null ? null : ctx.facts.percent(rate),
        monthlyAverage: {
          income: ctx.facts.money(baseline.monthlyIncome, currency),
          expenses: ctx.facts.money(baseline.monthlyExpenses, currency),
          monthsOfData: baseline.monthsOfData,
        },
        excludedCurrencies: baseline.excludedCurrencies,
      };

      if (period === 'this_month') {
        const dayOfMonth = ctx.today.slice(8, 10);
        const sameDays = (m: string, d: string) =>
          m === lastMonth && d.slice(8, 10) <= dayOfMonth;
        data.sameDaysLastMonth = {
          income: ctx.facts.money(sum('income', sameDays), currency),
          expenses: ctx.facts.money(sum('expense', sameDays), currency),
        };
      }

      const blocks: AdvisorBlock[] = [];
      const note = excludedNote(baseline.excludedCurrencies);
      const kpis = ctx.facts.blockId();
      blocks.push({
        id: kpis,
        kind: 'kpis',
        title: key(ADVISOR_TITLE_KEYS.cashFlow),
        ...(note ? { note } : {}),
        items: [
          {
            label: key(ADVISOR_METRIC_KEYS.income),
            value: money(income, currency),
            tone: 'positive',
          },
          {
            label: key(ADVISOR_METRIC_KEYS.expenses),
            value: money(expenses, currency),
            tone: 'negative',
          },
          {
            label: key(ADVISOR_METRIC_KEYS.net),
            value: money(net, currency),
            tone: net >= 0 ? 'positive' : 'negative',
          },
          ...(rate === null
            ? []
            : [
                {
                  label: key(ADVISOR_METRIC_KEYS.savingsRate),
                  value: percent(rate),
                },
              ]),
        ],
      });
      if (months.length > 1) {
        const bars = ctx.facts.blockId();
        blocks.push({
          id: bars,
          kind: 'bars',
          title: key(ADVISOR_TITLE_KEYS.cashFlow),
          unit: 'money',
          currency,
          stacked: false,
          series: [
            { key: 'income', label: key(ADVISOR_SERIES_KEYS.income) },
            { key: 'expenses', label: key(ADVISOR_SERIES_KEYS.expenses) },
          ],
          points: months.map((m) => ({
            key: m,
            label: text(m),
            values: {
              income: sum('income', (x) => x === m),
              expenses: sum('expense', (x) => x === m),
            },
          })),
        });
      }
      data.blocks = blocks.map((b) => b.id);
      return { data, blocks };
    },
  };
}

function monthBefore(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
