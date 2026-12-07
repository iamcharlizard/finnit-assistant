import { RecurringExpenseKind } from '@finnit/database';
import { cents } from '@finnit/rules/advisor-math';
import { monthlyEquivalent } from '@finnit/rules/schedule';
import { recurringSavings } from '@finnit/rules/recurring-savings';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  dayOf,
  excludedNote,
  healthReport,
  key,
  money,
  text,
  textValue,
} from './common';
import { oneOf } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const LEVELS = [
  'all',
  'essential',
  'reducible',
  'dispensable',
  'unclassified',
] as const;
const STATUSES = ['active', 'paused'] as const;

export function recurringTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'list_recurring',
    description:
      'Recurring expenses (subscriptions, utilities, rent, insurance, memberships; loans excluded) in the primary currency with their monthly and yearly cost, essential level judged by the AI from the questionnaire (essential, reducible, dispensable, or unclassified) and what cutting dispensable / trimming reducible ones would save. Filter by level; status paused lists paused ones (to resume). Expenses get refs (r1…).',
    parameters: objectSchema({
      level: { type: 'string', enum: [...LEVELS] },
      status: { type: 'string', enum: [...STATUSES] },
    }),
    async run(ctx, input) {
      const level = oneOf(input, 'level', LEVELS, 'all');
      const status = oneOf(input, 'status', STATUSES, 'active');
      const { baseline } = (await healthReport(ctx, deps)).inputs;
      const currency = baseline.currency;
      const expenses = await deps.prisma.recurringExpense.findMany({
        where: {
          userId: ctx.userId,
          active: status === 'active',
          currency,
          debtId: null,
          kind: { not: RecurringExpenseKind.loan },
        },
        select: {
          id: true,
          name: true,
          kind: true,
          amount: true,
          frequency: true,
          interval: true,
          essentialLevel: true,
          nextDueDate: true,
          endDate: true,
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      const all = expenses.map((e) => ({
        ...e,
        monthly: cents(
          monthlyEquivalent(Number(e.amount), e.frequency, e.interval),
        ),
      }));
      const savings = recurringSavings(
        all.map((e) => ({
          kind: e.kind,
          monthlyCost: e.monthly,
          essentialLevel: e.essentialLevel,
        })),
      );
      const shown = all
        .filter((e) =>
          level === 'all'
            ? true
            : level === 'unclassified'
              ? e.essentialLevel === null
              : e.essentialLevel === level,
        )
        .sort((a, b) => b.monthly - a.monthly);

      const blocks: AdvisorBlock[] = [];
      if (shown.length > 0) {
        const note = excludedNote(baseline.excludedCurrencies);
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.recurring),
          ...(note ? { note } : {}),
          columns: [
            { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
            {
              key: 'monthly',
              label: key(ADVISOR_COLUMN_KEYS.monthly),
              align: 'right',
            },
            {
              key: 'yearly',
              label: key(ADVISOR_COLUMN_KEYS.yearly),
              align: 'right',
            },
            { key: 'level', label: key(ADVISOR_COLUMN_KEYS.essentialLevel) },
          ],
          rows: shown.map((e) => ({
            id: e.id,
            cells: {
              name: textValue(text(safeName(e.name, '—'))),
              monthly: money(e.monthly, currency),
              yearly: money(e.monthly * 12, currency),
              level: textValue(
                key(ADVISOR_VALUE_KEYS[e.essentialLevel ?? 'unclassified']),
              ),
            },
            ...(e.essentialLevel === 'dispensable'
              ? { tone: 'warning' as const }
              : {}),
          })),
          totals: {
            monthly: money(
              shown.reduce((s, e) => s + e.monthly, 0),
              currency,
            ),
            yearly: money(
              shown.reduce((s, e) => s + e.monthly * 12, 0),
              currency,
            ),
          },
        });
      }
      if (status === 'active' && savings.analyzed.count > 0) {
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'kpis',
          title: key(ADVISOR_TITLE_KEYS.recurringSavings),
          items: [
            {
              label: key(ADVISOR_METRIC_KEYS.recurringTotal),
              value: money(
                all.reduce((s, e) => s + e.monthly, 0),
                currency,
              ),
            },
            {
              label: key(ADVISOR_METRIC_KEYS.potentialSavings),
              value: money(savings.savings.total.monthly, currency),
              tone: 'positive',
            },
            {
              label: key(ADVISOR_METRIC_KEYS.yearlySavings),
              value: money(savings.savings.total.yearly, currency),
              tone: 'positive',
            },
          ],
        });
      }

      return {
        data: {
          currency,
          status,
          expenses: shown.map((e) => ({
            ref: ctx.refs.ref('r', e.id),
            name: safeName(e.name, '—'),
            kind: e.kind,
            monthly: ctx.facts.money(e.monthly, currency),
            yearly: ctx.facts.money(e.monthly * 12, currency),
            essentialLevel: e.essentialLevel ?? 'unclassified',
            nextDue: e.nextDueDate
              ? ctx.facts.date(dayOf(e.nextDueDate))
              : null,
            endDate: e.endDate ? ctx.facts.date(dayOf(e.endDate)) : null,
          })),
          totalMonthly: ctx.facts.money(
            all.reduce((s, e) => s + e.monthly, 0),
            currency,
          ),
          unclassified: savings.pending,
          savings: {
            cutDispensableMonthly: ctx.facts.money(
              savings.savings.dispensable.monthly,
              currency,
            ),
            trimReducibleMonthly: ctx.facts.money(
              savings.savings.reducible.monthly,
              currency,
            ),
            totalMonthly: ctx.facts.money(
              savings.savings.total.monthly,
              currency,
            ),
            totalYearly: ctx.facts.money(
              savings.savings.total.yearly,
              currency,
            ),
          },
          excludedCurrencies: baseline.excludedCurrencies,
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
