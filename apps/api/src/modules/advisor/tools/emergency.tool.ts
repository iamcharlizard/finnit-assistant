import { emergencyRunway } from '@finnit/rules/emergency-runway';
import {
  ADVISOR_METRIC_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  count,
  excludedNote,
  healthReport,
  key,
  money,
  textValue,
} from './common';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

export function emergencyTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_emergency_fund',
    description:
      'Emergency fund: liquid money (cash, debit, savings, e-wallets in the total), the monthly spending it must cover (essential spending when the recurring expenses were classified, else all spending), how many months it lasts, its level (critical, short, fair, solid) and what is missing for 3 and 6 months.',
    parameters: objectSchema({}),
    async run(ctx) {
      const inputs = (await healthReport(ctx, deps)).inputs;
      const currency = inputs.baseline.currency;
      const r = emergencyRunway({
        liquidBalance: inputs.liquidBalance,
        essentialMonthlySpend: inputs.essentialMonthlySpend,
        monthlyExpenses: inputs.baseline.monthlyExpenses,
      });
      const id = ctx.facts.blockId();
      const note = excludedNote(inputs.baseline.excludedCurrencies);
      return {
        data: {
          currency,
          liquid: ctx.facts.money(inputs.liquidBalance, currency),
          monthlySpend: ctx.facts.money(r.monthlySpend, currency),
          basis: inputs.essentialMonthlySpend
            ? 'essential spending'
            : 'all spending',
          months:
            r.months === null ? null : ctx.facts.number(r.months, 'months'),
          level: r.level,
          target3Months: ctx.facts.money(r.targets.three, currency),
          target6Months: ctx.facts.money(r.targets.six, currency),
          missingFor3: ctx.facts.money(r.gap.three, currency),
          missingFor6: ctx.facts.money(r.gap.six, currency),
          blocks: [id],
        },
        blocks: [
          {
            id,
            kind: 'kpis',
            title: key(ADVISOR_TITLE_KEYS.emergencyFund),
            ...(note ? { note } : {}),
            items: [
              {
                label: key(ADVISOR_METRIC_KEYS.emergencySaved),
                value: money(inputs.liquidBalance, currency),
              },
              {
                label: key(ADVISOR_METRIC_KEYS.monthsCovered),
                value:
                  r.months === null
                    ? textValue(key(ADVISOR_VALUE_KEYS.none))
                    : count(r.months, 'months'),
                tone:
                  r.level === 'critical'
                    ? 'negative'
                    : r.level === 'short'
                      ? 'warning'
                      : 'positive',
              },
              {
                label: key(ADVISOR_METRIC_KEYS.emergencyTarget),
                value: money(r.targets.six, currency),
              },
            ],
          },
        ],
      };
    },
  };
}
