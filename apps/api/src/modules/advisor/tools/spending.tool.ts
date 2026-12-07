import { addMonthsTo, cents } from '@finnit/rules/advisor-math';
import { spendingAnomalies } from '@finnit/rules/spending-anomalies';
import type { AdvisorBlock, AdvisorLabel } from '@finnit/rules/advisor-blocks';
import { loadCategoryI18n } from '../../categories/category-names';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { healthReport, key, money, percent, text } from './common';
import { oneOf } from './input';
import { countedMovements, periodMonths } from './movements';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const SPENDING_PERIODS = ['this_month', 'last_month', 'last_3_months'] as const;
/** Months before the period the averages and anomalies look at. */
const HISTORY_MONTHS = 6;
const PRIVATE = 'private';
const NONE = 'uncategorized';
const DONUT_SLICES = 6;

export function spendingTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_spending_by_category',
    description:
      'Expenses by category for a period (primary currency): amount, share, the 6-month average before it and unusual changes (spike, drop, new). Categories get refs (k1…) usable in propose_action create_budget. Private movements are grouped as "private".',
    parameters: objectSchema(
      { period: { type: 'string', enum: [...SPENDING_PERIODS] } },
      ['period'],
    ),
    async run(ctx, input) {
      const period = oneOf(input, 'period', SPENDING_PERIODS, 'this_month');
      const currency = (await healthReport(ctx, deps)).inputs.baseline.currency;
      const months = periodMonths(ctx.today, period);
      const historyStart = addMonthsTo(months[0], -HISTORY_MONTHS);
      const rows = (
        await countedMovements(
          deps,
          ctx,
          currency,
          historyStart,
          months[months.length - 1],
        )
      ).filter((r) => r.type === 'expense');

      const groupOf = (r: (typeof rows)[number]) =>
        r.hidden ? PRIVATE : (r.categoryId ?? NONE);
      const current = new Map<string, number>();
      const previous = new Map<string, Map<string, number>>();
      for (const r of rows) {
        const g = groupOf(r);
        if (months.includes(r.month)) {
          current.set(g, (current.get(g) ?? 0) + r.amount);
        } else {
          const byMonth = previous.get(g) ?? new Map<string, number>();
          byMonth.set(r.month, (byMonth.get(r.month) ?? 0) + r.amount);
          previous.set(g, byMonth);
        }
      }
      const historyMonths = Array.from({ length: HISTORY_MONTHS }, (_, i) =>
        addMonthsTo(historyStart, i),
      );
      const scale = months.length; // compare per month
      const anomalies = spendingAnomalies(
        [...new Set([...current.keys(), ...previous.keys()])].map((g) => ({
          key: g,
          current: (current.get(g) ?? 0) / scale,
          previous: historyMonths.map((m) => previous.get(g)?.get(m) ?? 0),
        })),
        { minAmount: 100 },
      );
      const byKey = new Map(anomalies.map((a) => [a.key, a]));
      const names = await loadCategoryI18n(
        deps.prisma,
        [...current.keys()].filter((g) => g !== PRIVATE && g !== NONE),
        ctx.locale,
      );
      const labelOf = (g: string): AdvisorLabel =>
        g === PRIVATE
          ? key(ADVISOR_VALUE_KEYS.privateMovements)
          : g === NONE
            ? key(ADVISOR_VALUE_KEYS.unclassified)
            : text(safeName(names.get(g)?.name, '—'));
      const total = cents([...current.values()].reduce((s, v) => s + v, 0));
      const sorted = [...current.entries()]
        .map(([g, amount]) => ({ g, amount: cents(amount) }))
        .sort((a, b) => b.amount - a.amount);

      const categories = sorted.map(({ g, amount }) => {
        const a = byKey.get(g);
        const ref = g === PRIVATE || g === NONE ? null : ctx.refs.ref('k', g);
        return {
          ref,
          name:
            g === PRIVATE
              ? 'private'
              : g === NONE
                ? 'uncategorized'
                : safeName(names.get(g)?.name, '—'),
          amount: ctx.facts.money(amount, currency, g === PRIVATE),
          share: ctx.facts.percent(total > 0 ? (amount / total) * 100 : 0),
          monthlyAverageBefore: a
            ? ctx.facts.money(a.average, currency, g === PRIVATE)
            : null,
          change: a?.flag ?? null,
          changePct:
            a?.changePct == null ? null : ctx.facts.percent(a.changePct),
        };
      });

      const blocks: AdvisorBlock[] = [];
      const donutId = ctx.facts.blockId();
      const top = sorted.slice(0, DONUT_SLICES);
      const rest = cents(
        sorted.slice(DONUT_SLICES).reduce((s, x) => s + x.amount, 0),
      );
      blocks.push({
        id: donutId,
        kind: 'donut',
        title: key(ADVISOR_TITLE_KEYS.spendingByCategory),
        currency,
        slices: [
          ...top.map(({ g, amount }) => ({
            key: g,
            label: labelOf(g),
            value: amount,
          })),
          ...(rest > 0
            ? [
                {
                  key: 'other',
                  label: key(ADVISOR_VALUE_KEYS.other),
                  value: rest,
                },
              ]
            : []),
        ],
      });
      const tableId = ctx.facts.blockId();
      const hasPrivate = current.has(PRIVATE);
      blocks.push({
        id: tableId,
        kind: 'table',
        title: key(ADVISOR_TITLE_KEYS.spendingByCategory),
        ...(hasPrivate ? { note: key(ADVISOR_NOTE_KEYS.privateGrouped) } : {}),
        columns: [
          { key: 'category', label: key(ADVISOR_COLUMN_KEYS.category) },
          {
            key: 'amount',
            label: key(ADVISOR_COLUMN_KEYS.amount),
            align: 'right',
          },
          {
            key: 'share',
            label: key(ADVISOR_COLUMN_KEYS.share),
            align: 'right',
          },
          {
            key: 'average',
            label: key(ADVISOR_COLUMN_KEYS.average),
            align: 'right',
          },
        ],
        rows: sorted.map(({ g, amount }) => {
          const a = byKey.get(g);
          return {
            id: g,
            cells: {
              category: { kind: 'text', label: labelOf(g) },
              amount: money(amount, currency, g === PRIVATE),
              share: percent(total > 0 ? (amount / total) * 100 : 0),
              average: money(
                (a?.average ?? 0) * scale,
                currency,
                g === PRIVATE,
              ),
            },
            ...(a?.flag === 'spike' || a?.flag === 'new'
              ? { tone: 'warning' as const }
              : {}),
          };
        }),
        totals: { amount: money(total, currency) },
      });

      return {
        data: {
          period,
          currency,
          total: ctx.facts.money(total, currency),
          categories,
          note: 'monthlyAverageBefore and change compare per month',
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
