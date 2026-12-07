import { cents } from '@finnit/rules/advisor-math';
import type { AdvisorBlock } from '@finnit/rules/advisor-blocks';
import { NotFoundError } from '../../../common/exceptions/graphql-error.exception';
import { loadCategoryI18n } from '../../categories/category-names';
import type { BudgetSummary } from '../../budgets/dto/budget.dto';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_SERIES_KEYS,
  ADVISOR_TITLE_KEYS,
} from '../labels';
import { key, money, percent, text, textValue } from './common';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function budgetsTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_budget_status',
    description:
      "This month's budget: each category cap with what was spent, what is left and % used, over-budget and near-limit counts. hasBudget false when there is none this month (a budget can be proposed with propose_action create_budget). Categories get refs (k1…).",
    parameters: objectSchema({}),
    async run(ctx) {
      const [year, month] = ctx.today.split('-').map(Number);
      const budget = await deps.prisma.budget.findFirst({
        where: { userId: ctx.userId, year, month },
        select: { currency: true },
      });
      if (!budget) return { data: { hasBudget: false, year, month } };
      let summary: BudgetSummary;
      try {
        summary = await deps.budgets.getBudgetSummary(ctx.userId, year, month);
      } catch (error) {
        if (error instanceof NotFoundError)
          return { data: { hasBudget: false } };
        throw error;
      }
      const currency = budget.currency;
      const names = await loadCategoryI18n(
        deps.prisma,
        summary.categoryUsage.map((u) => u.categoryId),
        ctx.locale,
      );
      const nameOf = (id: string) => safeName(names.get(id)?.name, '—');
      const usage = [...summary.categoryUsage].sort(
        (a, b) => b.percentage - a.percentage,
      );
      const blocks: AdvisorBlock[] = [];
      if (usage.length) {
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.budgets),
          columns: [
            { key: 'category', label: key(ADVISOR_COLUMN_KEYS.category) },
            {
              key: 'budget',
              label: key(ADVISOR_COLUMN_KEYS.budget),
              align: 'right',
            },
            {
              key: 'spent',
              label: key(ADVISOR_COLUMN_KEYS.spent),
              align: 'right',
            },
            {
              key: 'left',
              label: key(ADVISOR_COLUMN_KEYS.left),
              align: 'right',
            },
            {
              key: 'progress',
              label: key(ADVISOR_COLUMN_KEYS.progress),
              align: 'right',
            },
          ],
          rows: usage.map((u) => ({
            id: u.categoryId,
            cells: {
              category: textValue(text(nameOf(u.categoryId))),
              budget: money(u.budgeted, currency),
              spent: money(u.spent, currency),
              left: money(u.remaining, currency),
              progress: percent(u.percentage),
            },
            ...(u.percentage > 100
              ? { tone: 'negative' as const }
              : u.percentage >= 80
                ? { tone: 'warning' as const }
                : {}),
          })),
          totals: {
            budget: money(summary.totalBudgeted, currency),
            spent: money(summary.totalSpent, currency),
            left: money(summary.totalRemaining, currency),
          },
        });
        blocks.push({
          id: ctx.facts.blockId(),
          kind: 'bars',
          title: key(ADVISOR_TITLE_KEYS.budgets),
          unit: 'money',
          currency,
          stacked: false,
          series: [
            { key: 'budget', label: key(ADVISOR_SERIES_KEYS.budget) },
            { key: 'spent', label: key(ADVISOR_SERIES_KEYS.spent) },
          ],
          points: usage.slice(0, 8).map((u) => ({
            key: u.categoryId,
            label: text(nameOf(u.categoryId)),
            values: { budget: cents(u.budgeted), spent: cents(u.spent) },
          })),
        });
      }
      return {
        data: {
          hasBudget: true,
          currency,
          totalBudgeted: ctx.facts.money(summary.totalBudgeted, currency),
          totalSpent: ctx.facts.money(summary.totalSpent, currency),
          totalLeft: ctx.facts.money(summary.totalRemaining, currency),
          used: ctx.facts.percent(summary.overallPercentage),
          overBudget: summary.categoriesOverBudget,
          nearLimit: summary.categoriesNearBudget,
          categories: usage.map((u) => ({
            ref: ctx.refs.ref('k', u.categoryId),
            name: nameOf(u.categoryId),
            budget: ctx.facts.money(u.budgeted, currency),
            spent: ctx.facts.money(u.spent, currency),
            left: ctx.facts.money(u.remaining, currency),
            used: ctx.facts.percent(u.percentage),
          })),
          note: 'Spent counts every expense of the month in that category; the total counts all expenses.',
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
