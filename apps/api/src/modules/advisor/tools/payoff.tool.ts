import { comparePayoff, type PayoffPlan } from '@finnit/rules/payoff';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_COMPARE_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { count, day, healthReport, key, money, textValue } from './common';
import { debtNames } from './debts.tool';
import { requiredNumber } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const MAX_POINTS = 121;

export function payoffTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'compare_payoff_strategies',
    description:
      'Avalanche (highest rate first) vs snowball (smallest balance first) for paying off all open debts with an extra monthly amount on top of the minimums, against paying only minimums: months to be debt free, total interest, interest and months saved, and the order. Interest and months saved are null when paying only minimums never ends; nonAmortizing lists debts whose minimum payment does not cover their monthly interest (explain that on minimums alone they never go down). extraMonthly is in the primary currency (0 allowed).',
    parameters: objectSchema({ extraMonthly: { type: 'number', minimum: 0 } }, [
      'extraMonthly',
    ]),
    async run(ctx, input) {
      const extra = requiredNumber(input, 'extraMonthly', {
        min: 0,
        max: 10_000_000,
      });
      const { debts, baseline } = (await healthReport(ctx, deps)).inputs;
      const currency = baseline.currency;
      if (debts.length === 0) return { data: { debts: 0 } };
      const names = debtNames(ctx, debts);
      const startMonth = ctx.today.slice(0, 7);
      const result = comparePayoff({
        debts: debts.map((d) => ({
          id: d.row.id,
          balance: d.balance,
          minPayment: d.monthlyPayment,
          monthlyRate: d.monthlyRate,
        })),
        extraMonthly: extra,
        startMonth,
      });
      const lastMonth = (p: PayoffPlan) =>
        p.months === null
          ? null
          : p.debts
              .map((d) => d.payoffMonth ?? '')
              .sort()
              .pop() || null;
      const planData = (p: PayoffPlan) => ({
        months: p.months === null ? null : ctx.facts.number(p.months, 'months'),
        debtFreeMonth: lastMonth(p) ? ctx.facts.date(lastMonth(p)!) : null,
        totalInterest: ctx.facts.money(p.totalInterest, currency),
        order: p.order.map((id) => ctx.refs.ref('d', id)),
      });
      const monthsValue = (p: PayoffPlan) =>
        p.months === null
          ? textValue(key(ADVISOR_VALUE_KEYS.none))
          : count(p.months, 'months');
      const savedValue = (amount: number | null) =>
        amount === null
          ? textValue(key(ADVISOR_VALUE_KEYS.none))
          : money(amount, currency);
      const dateValue = (p: PayoffPlan) =>
        lastMonth(p)
          ? day(lastMonth(p)!)
          : textValue(key(ADVISOR_VALUE_KEYS.noDate));

      const blocks: AdvisorBlock[] = [];
      const cmp = ctx.facts.blockId();
      blocks.push({
        id: cmp,
        kind: 'comparison',
        title: key(ADVISOR_TITLE_KEYS.payoffStrategies),
        beforeLabel: key(ADVISOR_COMPARE_KEYS.avalanche),
        afterLabel: key(ADVISOR_COMPARE_KEYS.snowball),
        rows: [
          {
            key: 'months',
            label: key(ADVISOR_COLUMN_KEYS.months),
            before: monthsValue(result.avalanche),
            after: monthsValue(result.snowball),
            better: 'lower',
          },
          {
            key: 'debtFree',
            label: key(ADVISOR_METRIC_KEYS.debtFreeDate),
            before: dateValue(result.avalanche),
            after: dateValue(result.snowball),
          },
          {
            key: 'interest',
            label: key(ADVISOR_METRIC_KEYS.totalInterest),
            before: money(result.avalanche.totalInterest, currency),
            after: money(result.snowball.totalInterest, currency),
            better: 'lower',
          },
          {
            key: 'saved',
            label: key(ADVISOR_METRIC_KEYS.interestSaved),
            before: savedValue(result.interestSaved.avalanche),
            after: savedValue(result.interestSaved.snowball),
            better: 'higher',
          },
        ],
      });
      const points = (p: PayoffPlan) =>
        p.series.slice(0, MAX_POINTS).map((s) => ({
          x: s.index === 0 ? startMonth : s.month!,
          y: s.balance,
        }));
      const line = ctx.facts.blockId();
      blocks.push({
        id: line,
        kind: 'line',
        title: key(ADVISOR_TITLE_KEYS.debtProjection),
        unit: 'money',
        currency,
        series: [
          {
            key: 'current',
            label: key(ADVISOR_SERIES_KEYS.current),
            points: points(result.baseline),
          },
          {
            key: 'avalanche',
            label: key(ADVISOR_SERIES_KEYS.avalanche),
            points: points(result.avalanche),
          },
          {
            key: 'snowball',
            label: key(ADVISOR_SERIES_KEYS.snowball),
            points: points(result.snowball),
          },
        ],
      });

      return {
        data: {
          currency,
          extraMonthly: ctx.facts.money(extra, currency),
          debts: debts.map((d) => ({
            ref: ctx.refs.ref('d', d.row.id),
            name: names.get(d.row.id),
          })),
          minimumsOnly: planData(result.baseline),
          avalanche: planData(result.avalanche),
          snowball: planData(result.snowball),
          best: result.best,
          interestSaved: {
            avalanche:
              result.interestSaved.avalanche === null
                ? null
                : ctx.facts.money(result.interestSaved.avalanche, currency),
            snowball:
              result.interestSaved.snowball === null
                ? null
                : ctx.facts.money(result.interestSaved.snowball, currency),
          },
          monthsSaved: {
            avalanche:
              result.monthsSaved.avalanche === null
                ? null
                : ctx.facts.number(result.monthsSaved.avalanche, 'months'),
            snowball:
              result.monthsSaved.snowball === null
                ? null
                : ctx.facts.number(result.monthsSaved.snowball, 'months'),
          },
          ...(result.nonAmortizing.length
            ? {
                nonAmortizing: result.nonAmortizing.map((id) =>
                  ctx.refs.ref('d', id),
                ),
                note: 'These debts have a minimum payment that does not cover their monthly interest: paying only the minimum they never go down, so there is no minimums-only payoff date or interest saved to compare.',
              }
            : {}),
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
