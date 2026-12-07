import { goalFeasibility } from '@finnit/rules/goal-feasibility';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  dayOf,
  healthReport,
  key,
  money,
  percent,
  text,
  textValue,
} from './common';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const STATUS_LABEL = {
  reached: ADVISOR_VALUE_KEYS.done,
  on_track: ADVISOR_VALUE_KEYS.onTrack,
  stretch: ADVISOR_VALUE_KEYS.warning,
  off_track: ADVISOR_VALUE_KEYS.behind,
  overdue: ADVISOR_VALUE_KEYS.overdue,
  no_pace: ADVISOR_VALUE_KEYS.none,
} as const;

export function goalsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_goals_status',
    description:
      "Savings goals: target, saved, remaining, due date, what is needed a month to arrive on time, the month it would be reached at the user's monthly surplus, and status (reached, on_track, stretch, off_track, overdue, no_pace). Goals get refs (g1…) usable in propose_action add_goal_contribution.",
    parameters: objectSchema({}),
    async run(ctx) {
      const inputs = (await healthReport(ctx, deps)).inputs;
      const surplus = Math.max(
        0,
        inputs.baseline.monthlyIncome - inputs.baseline.monthlyExpenses,
      );
      const goals = await deps.goals.findMany(ctx.userId);
      const rows = goals.map((g) => ({
        goal: g,
        f: goalFeasibility({
          today: ctx.today,
          target: g.targetAmount,
          saved: g.currentAmount,
          dueDate: g.dueDate ? dayOf(g.dueDate) : null,
          monthlySurplus: surplus,
        }),
      }));
      const blocks: AdvisorBlock[] = [];
      if (rows.length) {
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.goals),
          columns: [
            { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
            {
              key: 'saved',
              label: key(ADVISOR_COLUMN_KEYS.saved),
              align: 'right',
            },
            {
              key: 'target',
              label: key(ADVISOR_COLUMN_KEYS.target),
              align: 'right',
            },
            {
              key: 'progress',
              label: key(ADVISOR_COLUMN_KEYS.progress),
              align: 'right',
            },
            { key: 'status', label: key(ADVISOR_COLUMN_KEYS.status) },
          ],
          rows: rows.map(({ goal, f }) => ({
            id: goal.id,
            cells: {
              name: textValue(text(safeName(goal.name, '—'))),
              saved: money(goal.currentAmount, goal.currency),
              target: money(goal.targetAmount, goal.currency),
              progress: percent(
                goal.targetAmount > 0
                  ? (goal.currentAmount / goal.targetAmount) * 100
                  : 0,
              ),
              status: textValue(key(STATUS_LABEL[f.status])),
            },
            ...(f.status === 'off_track' || f.status === 'overdue'
              ? { tone: 'warning' as const }
              : {}),
          })),
        });
      }
      return {
        data: {
          monthlySurplus: ctx.facts.money(surplus, inputs.baseline.currency),
          goals: rows.map(({ goal, f }) => ({
            ref: ctx.refs.ref('g', goal.id),
            name: safeName(goal.name, '—'),
            currency: goal.currency,
            target: ctx.facts.money(goal.targetAmount, goal.currency),
            saved: ctx.facts.money(goal.currentAmount, goal.currency),
            remaining: ctx.facts.money(f.remaining, goal.currency),
            dueDate: goal.dueDate ? ctx.facts.date(dayOf(goal.dueDate)) : null,
            neededMonthly:
              f.neededMonthly === null
                ? null
                : ctx.facts.money(f.neededMonthly, goal.currency),
            projectedMonth: f.projectedMonth
              ? ctx.facts.date(f.projectedMonth)
              : null,
            status: f.status,
          })),
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
