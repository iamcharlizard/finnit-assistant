import { affordability, type PurchaseKind } from '@finnit/rules/affordability';
import type { AdvisorBlock, AdvisorValue } from '@finnit/rules/advisor-blocks';
import {
  ADVISOR_COMPARE_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
  ADVISOR_VERDICT_KEYS,
} from '../labels';
import { count, healthReport, key, money, percent, textValue } from './common';
import { oneOf, optionalDay, optionalNumber, requiredNumber } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const KINDS: readonly PurchaseKind[] = ['one_off', 'recurring', 'loan', 'msi'];

export function affordabilityTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'simulate_affordability',
    description:
      'Can the user afford a purchase? Projects the next 12 months of their money before and after: lowest balance, savings rate, debt-to-income, emergency months and health score, with a verdict (comfortable, tight, risky, not_affordable) and the reasons. kind: one_off (paid at once), recurring (amount each charge; frequencyMonthly charges a month, default 1), loan (amount financed, months, annualRate %), msi (price paid in months without interest). Amounts in the primary currency. Ask the user (ask_user purchase_kind) instead of guessing the kind.',
    parameters: objectSchema(
      {
        kind: { type: 'string', enum: [...KINDS] },
        amount: { type: 'number', minimum: 0 },
        date: {
          type: 'string',
          description:
            'YYYY-MM-DD of the purchase or first charge; default today',
        },
        months: { type: 'integer', minimum: 1, maximum: 120 },
        annualRate: { type: 'number', minimum: 0, maximum: 300 },
        frequencyMonthly: { type: 'number', minimum: 0, maximum: 31 },
      },
      ['kind', 'amount'],
    ),
    async run(ctx, input) {
      const kind = oneOf(input, 'kind', KINDS);
      const amount = requiredNumber(input, 'amount', {
        min: 0.01,
        max: 100_000_000,
      });
      const inputs = (await healthReport(ctx, deps)).inputs;
      const currency = inputs.baseline.currency;
      const result = affordability({
        today: ctx.today,
        baseline: {
          monthlyIncome: inputs.baseline.monthlyIncome,
          monthlyExpenses: inputs.baseline.monthlyExpenses,
          monthlyDebtPayments: inputs.monthlyDebtPayments,
          liquidBalance: inputs.liquidBalance,
          essentialMonthlySpend: inputs.essentialMonthlySpend,
          currency,
        },
        healthInput: inputs.input,
        purchase: {
          kind,
          amount,
          date: optionalDay(input, 'date') ?? ctx.today,
          months: optionalNumber(input, 'months', {
            min: 1,
            max: 120,
            integer: true,
          }),
          annualRate: optionalNumber(input, 'annualRate', { min: 0, max: 300 }),
          frequencyMonthly: optionalNumber(input, 'frequencyMonthly', {
            min: 0,
            max: 31,
          }),
        },
      });
      const none = textValue(key(ADVISOR_VALUE_KEYS.none));
      const pct = (v: number | null): AdvisorValue =>
        v === null ? none : percent(v);
      const months = (v: number | null): AdvisorValue =>
        v === null ? none : count(v, 'months');
      const side = (s: typeof result.before) => ({
        lowestBalance: ctx.facts.money(s.minBalance, currency),
        firstNegativeMonth: s.firstNegativeMonth
          ? ctx.facts.date(s.firstNegativeMonth)
          : null,
        savingsRate:
          s.savingsRate === null ? null : ctx.facts.percent(s.savingsRate),
        debtToIncome:
          s.debtToIncome === null ? null : ctx.facts.percent(s.debtToIncome),
        emergencyMonths:
          s.runwayMonths === null
            ? null
            : ctx.facts.number(s.runwayMonths, 'months'),
        health: s.health
          ? {
              score: ctx.facts.number(s.health.score, 'points'),
              level: s.health.level,
            }
          : null,
      });

      const blocks: AdvisorBlock[] = [
        {
          id: ctx.facts.blockId(),
          kind: 'comparison',
          title: key(ADVISOR_TITLE_KEYS.affordability),
          beforeLabel: key(ADVISOR_COMPARE_KEYS.now),
          afterLabel: key(ADVISOR_COMPARE_KEYS.withPurchase),
          rows: [
            {
              key: 'lowest',
              label: key(ADVISOR_METRIC_KEYS.lowestBalance),
              before: money(result.before.minBalance, currency),
              after: money(result.after.minBalance, currency),
              better: 'higher',
            },
            {
              key: 'savings',
              label: key(ADVISOR_METRIC_KEYS.savingsRate),
              before: pct(result.before.savingsRate),
              after: pct(result.after.savingsRate),
              better: 'higher',
            },
            {
              key: 'dti',
              label: key(ADVISOR_METRIC_KEYS.debtToIncome),
              before: pct(result.before.debtToIncome),
              after: pct(result.after.debtToIncome),
              better: 'lower',
            },
            {
              key: 'runway',
              label: key(ADVISOR_METRIC_KEYS.emergencyMonths),
              before: months(result.before.runwayMonths),
              after: months(result.after.runwayMonths),
              better: 'higher',
            },
            ...(result.before.health && result.after.health
              ? [
                  {
                    key: 'health',
                    label: key(ADVISOR_METRIC_KEYS.healthScore),
                    before: count(result.before.health.score, 'points'),
                    after: count(result.after.health.score, 'points'),
                    better: 'higher' as const,
                  },
                ]
              : []),
          ],
          verdict: {
            level: result.verdict,
            label: key(ADVISOR_VERDICT_KEYS[result.verdict]),
          },
        },
        {
          id: ctx.facts.blockId(),
          kind: 'line',
          title: key(ADVISOR_TITLE_KEYS.balanceProjection),
          unit: 'money',
          currency,
          zeroLine: true,
          series: [
            {
              key: 'before',
              label: key(ADVISOR_SERIES_KEYS.before),
              points: result.projection.map((p) => ({
                x: p.month,
                y: p.before,
              })),
            },
            {
              key: 'after',
              label: key(ADVISOR_SERIES_KEYS.after),
              points: result.projection.map((p) => ({
                x: p.month,
                y: p.after,
              })),
            },
          ],
        },
      ];
      return {
        data: {
          currency,
          verdict: result.verdict,
          reasons: result.reasons,
          cost: {
            upfront: ctx.facts.money(result.cost.upfront, currency),
            monthly: ctx.facts.money(result.cost.monthly, currency),
            months: result.cost.months,
            total: ctx.facts.money(result.cost.total, currency),
            interest: ctx.facts.money(result.cost.interest, currency),
          },
          before: side(result.before),
          after: side(result.after),
          excludedCurrencies: inputs.baseline.excludedCurrencies,
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
