import { compareMsiVsCash } from '@finnit/rules/msi-vs-cash';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_COMPARE_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { healthReport, key, money, textValue } from './common';
import { optionalNumber, requiredNumber } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function msiTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'compare_msi_vs_cash',
    description:
      'Paying a price in months without interest (MSI) vs paying cash (with an optional cash discount %): totals, the monthly installment and its share of income, what keeping the money saved would earn (savingsYieldPct, yearly %), the risk of the card rate if the statement is not paid in full (annualRate, yearly %), and a recommendation (cash, msi, either) with notes. Primary currency.',
    parameters: objectSchema(
      {
        price: { type: 'number', minimum: 0 },
        months: { type: 'integer', minimum: 2, maximum: 48 },
        cashDiscountPct: { type: 'number', minimum: 0, maximum: 90 },
        annualRate: { type: 'number', minimum: 0, maximum: 300 },
        savingsYieldPct: { type: 'number', minimum: 0, maximum: 50 },
      },
      ['price', 'months'],
    ),
    async run(ctx, input) {
      const price = requiredNumber(input, 'price', {
        min: 0.01,
        max: 100_000_000,
      });
      const months = requiredNumber(input, 'months', {
        min: 2,
        max: 48,
        integer: true,
      });
      const { baseline } = (await healthReport(ctx, deps)).inputs;
      const currency = baseline.currency;
      const r = compareMsiVsCash({
        price,
        months,
        cashDiscountPct: optionalNumber(input, 'cashDiscountPct', {
          min: 0,
          max: 90,
        }),
        annualRate: optionalNumber(input, 'annualRate', { min: 0, max: 300 }),
        savingsYieldPct: optionalNumber(input, 'savingsYieldPct', {
          min: 0,
          max: 50,
        }),
        monthlyIncome:
          baseline.monthlyIncome > 0 ? baseline.monthlyIncome : undefined,
      });
      const id = ctx.facts.blockId();
      return {
        data: {
          currency,
          recommendation: r.recommendation,
          notes: r.notes,
          cashTotal: ctx.facts.money(r.cashTotal, currency),
          msiTotal: ctx.facts.money(r.msiTotal, currency),
          monthlyInstallment: ctx.facts.money(r.monthlyInstallment, currency),
          cashSaving: ctx.facts.money(r.cashSaving, currency),
          yieldEarned: ctx.facts.money(r.yieldEarned, currency),
          msiNetCost: ctx.facts.money(r.msiNetCost, currency),
          installmentShareOfIncome:
            r.installmentSharePct === null
              ? null
              : ctx.facts.percent(r.installmentSharePct),
          interestIfNotPaidInFull:
            r.revolvingInterestMonth === null
              ? null
              : ctx.facts.money(r.revolvingInterestMonth, currency),
          blocks: [id],
        },
        blocks: [
          {
            id,
            kind: 'comparison',
            title: key(ADVISOR_TITLE_KEYS.msiVsCash),
            beforeLabel: key(ADVISOR_COMPARE_KEYS.cash),
            afterLabel: key(ADVISOR_COMPARE_KEYS.msi),
            rows: [
              {
                key: 'total',
                label: key(ADVISOR_METRIC_KEYS.totalCost),
                before: money(r.cashTotal, currency),
                after: money(r.msiNetCost, currency),
                better: 'lower',
              },
              {
                key: 'monthly',
                label: key(ADVISOR_COLUMN_KEYS.payment),
                before: textValue(key(ADVISOR_VALUE_KEYS.none)),
                after: money(r.monthlyInstallment, currency),
              },
            ],
          },
        ],
      };
    },
  };
}
