import { cashCrunch } from '@finnit/rules/cash-crunch';
import { dayDiff } from '@finnit/rules/advisor-math';
import {
  ADVISOR_MARKER_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_NOTE_KEYS,
} from '../labels';
import { day, healthReport, key, money } from './common';
import { optionalNumber } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function cashCrunchTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'detect_cash_crunch',
    description:
      'Day-by-day projection of liquid money for the next N days (7-90, default 45): scheduled and late payments, personal-loan installments, the usual spending and income spread per day. Lowest point, its date, the first day below zero and the biggest payments. An estimate.',
    parameters: objectSchema({
      days: { type: 'integer', minimum: 7, maximum: 90 },
    }),
    async run(ctx, input) {
      const days =
        optionalNumber(input, 'days', { min: 7, max: 90, integer: true }) ?? 45;
      const inputs = (await healthReport(ctx, deps)).inputs;
      const currency = inputs.baseline.currency;
      const flows = await deps.finance.projectionFlows(
        ctx.userId,
        inputs.baseline,
        ctx.today,
        days,
        inputs.overdue,
      );
      const r = cashCrunch({
        today: ctx.today,
        days,
        startBalance: inputs.liquidBalance,
        ...flows,
      });
      const kpis = ctx.facts.blockId();
      const line = ctx.facts.blockId();
      return {
        data: {
          currency,
          days,
          start: ctx.facts.money(inputs.liquidBalance, currency),
          lowest: ctx.facts.money(r.minBalance, currency),
          lowestDate: ctx.facts.date(r.minDate),
          firstNegativeDate: r.firstNegativeDate
            ? ctx.facts.date(r.firstNegativeDate)
            : null,
          daysUntilNegative: r.firstNegativeDate
            ? dayDiff(ctx.today, r.firstNegativeDate)
            : null,
          cushion: ctx.facts.money(inputs.bufferAmount, currency),
          biggestPayments: r.largestOutflows.map((o) => ({
            date: ctx.facts.date(o.date),
            amount: ctx.facts.money(o.amount, currency),
          })),
          paymentsWithoutDate: r.undated,
          blocks: [kpis, line],
        },
        blocks: [
          {
            id: kpis,
            kind: 'kpis',
            title: key(ADVISOR_TITLE_KEYS.cashCrunch),
            note: key(ADVISOR_NOTE_KEYS.estimate),
            items: [
              {
                label: key(ADVISOR_METRIC_KEYS.lowestBalance),
                value: money(r.minBalance, currency),
                tone:
                  r.minBalance < 0
                    ? 'negative'
                    : r.minBalance < inputs.bufferAmount
                      ? 'warning'
                      : 'positive',
              },
              {
                label: key(ADVISOR_METRIC_KEYS.lowestBalanceDate),
                value: day(r.minDate),
              },
            ],
          },
          {
            id: line,
            kind: 'line',
            title: key(ADVISOR_TITLE_KEYS.balanceProjection),
            unit: 'money',
            currency,
            zeroLine: true,
            series: [
              {
                key: 'balance',
                label: key(ADVISOR_SERIES_KEYS.projected),
                points: r.series.map((d) => ({ x: d.date, y: d.balance })),
              },
            ],
            markers: [
              { x: ctx.today, label: key(ADVISOR_MARKER_KEYS.today) },
              ...(r.firstNegativeDate
                ? [
                    {
                      x: r.firstNegativeDate,
                      label: key(ADVISOR_MARKER_KEYS.belowZero),
                    },
                  ]
                : []),
            ],
          },
        ],
      };
    },
  };
}
