import { OccurrenceStatus, RecurringExpenseKind } from '@finnit/database';
import { addMonthsTo } from '@finnit/rules/advisor-math';
import { priceChanges } from '@finnit/rules/price-changes';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import { safeName } from '../guardrails';
import { ADVISOR_COLUMN_KEYS, ADVISOR_TITLE_KEYS } from '../labels';
import {
  dateOf,
  day,
  dayOf,
  healthReport,
  key,
  money,
  percent,
  text,
  textValue,
} from './common';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const LOOKBACK_MONTHS = 12;

export function priceChangesTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'detect_price_increases',
    description:
      'Recurring expenses whose charged amount changed in the last 12 months (from the paid payments): previous and new amount, change %, since when. Primary currency. Expenses get refs (r1…).',
    parameters: objectSchema({}),
    async run(ctx) {
      const { baseline } = (await healthReport(ctx, deps)).inputs;
      const currency = baseline.currency;
      const since = `${addMonthsTo(ctx.today.slice(0, 7), -LOOKBACK_MONTHS)}-01`;
      const rows = await deps.prisma.recurringOccurrence.findMany({
        where: {
          status: OccurrenceStatus.paid,
          dueDate: { gte: dateOf(since) },
          recurringExpense: {
            userId: ctx.userId,
            active: true,
            currency,
            debtId: null,
            kind: { not: RecurringExpenseKind.loan },
          },
        },
        select: {
          recurringExpenseId: true,
          dueDate: true,
          expectedAmount: true,
          paidAmount: true,
          transaction: { select: { amount: true } },
          recurringExpense: { select: { name: true } },
        },
        orderBy: { dueDate: 'asc' },
      });
      const names = new Map<string, string>();
      const byExpense = new Map<string, { date: string; amount: number }[]>();
      for (const r of rows) {
        names.set(r.recurringExpenseId, safeName(r.recurringExpense.name, '—'));
        const amount = r.transaction
          ? Number(r.transaction.amount)
          : Number(r.paidAmount) > 0
            ? Number(r.paidAmount)
            : Number(r.expectedAmount);
        const list = byExpense.get(r.recurringExpenseId) ?? [];
        list.push({ date: dayOf(r.dueDate), amount });
        byExpense.set(r.recurringExpenseId, list);
      }
      const changes = priceChanges(
        [...byExpense].map(([id, occurrences]) => ({ id, occurrences })),
      );
      const blocks: AdvisorBlock[] = [];
      if (changes.length) {
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.priceIncreases),
          columns: [
            { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
            {
              key: 'from',
              label: key(ADVISOR_COLUMN_KEYS.previousAmount),
              align: 'right',
            },
            {
              key: 'to',
              label: key(ADVISOR_COLUMN_KEYS.newAmount),
              align: 'right',
            },
            {
              key: 'change',
              label: key(ADVISOR_COLUMN_KEYS.change),
              align: 'right',
            },
            { key: 'since', label: key(ADVISOR_COLUMN_KEYS.date) },
          ],
          rows: changes.map((c) => ({
            id: c.id,
            cells: {
              name: textValue(text(names.get(c.id) ?? '—')),
              from: money(c.from, currency),
              to: money(c.to, currency),
              change: percent(c.changePct),
              since: day(c.since),
            },
            tone:
              c.direction === 'up'
                ? ('warning' as const)
                : ('positive' as const),
          })),
        });
      }
      return {
        data: {
          currency,
          changes: changes.map((c) => ({
            ref: ctx.refs.ref('r', c.id),
            name: names.get(c.id),
            direction: c.direction,
            from: ctx.facts.money(c.from, currency),
            to: ctx.facts.money(c.to, currency),
            difference: ctx.facts.money(c.difference, currency),
            changePct: ctx.facts.percent(c.changePct),
            since: ctx.facts.date(c.since),
          })),
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
