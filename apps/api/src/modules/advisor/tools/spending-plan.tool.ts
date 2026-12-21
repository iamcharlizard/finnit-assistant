import type { AdvisorBlock, AdvisorValue } from '@finnit/rules/advisor-blocks';
import {
  CARD_UTILIZATION_TARGET,
  EMERGENCY_TARGET_MONTHS,
  IDEAL_SAVINGS_RATE,
} from '@finnit/rules/spending-plan';
import {
  SAVINGS_TARGET_MAX,
  SAVINGS_TARGET_MIN,
} from '../../financial-health/spending-plan.service';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_COMPARE_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import {
  count,
  excludedNote,
  healthReport,
  key,
  money,
  percent,
  text,
  textValue,
} from './common';
import { optionalNumber, optionalString } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

/**
 * "¿Cuánto puedo gastar / usar de mi tarjeta al mes?": the spending plan
 * (`@finnit/rules/spending-plan`) worked out from the user's own averages.
 * An extrapolation by fixed rules, every figure a fact.
 */
export function spendingPlanTool(deps: ToolDeps): AdvisorTool {
  return {
    name: 'get_spending_plan',
    description: `Monthly spending plan, extrapolated from the user's own averages (primary currency): income, the savings rate (the user's saved target, else a suggested one: keep what they save if it is ${IDEAL_SAVINGS_RATE} % or more, else one step up between 10 % and ${IDEAL_SAVINGS_RATE} %, never more than fixed payments allow), fixed payments (recurring + debt payments), what is left for everyday spending and how much they must cut or still have, the emergency fund gap for ${EMERGENCY_TARGET_MONTHS} months, the health score now vs following the plan, and per credit card: average use, fixed payments on it, the recommended monthly amount (habits kept, at most ${CARD_UTILIZATION_TARGET} % of the limit) and the maximum. Use it for "how much can I spend / use my card / save a month". Optional savingsRate (a rate to try, not saved), monthlyIncome (an income the user said), cardRef (c1… for one card).`,
    parameters: objectSchema({
      savingsRate: {
        type: 'integer',
        minimum: SAVINGS_TARGET_MIN,
        maximum: SAVINGS_TARGET_MAX,
        description:
          'A savings rate (%) to try instead of the saved/suggested one',
      },
      monthlyIncome: {
        type: 'number',
        minimum: 0,
        description: 'A monthly income the user said, instead of their average',
      },
      cardRef: {
        type: 'string',
        description: 'A card ref (c1…) for one card; omit for every card',
      },
    }),
    async run(ctx, input) {
      const savingsRate = optionalNumber(input, 'savingsRate', {
        min: SAVINGS_TARGET_MIN,
        max: SAVINGS_TARGET_MAX,
        integer: true,
      });
      const monthlyIncome = optionalNumber(input, 'monthlyIncome', { min: 0 });
      const ref = optionalString(input, 'cardRef');
      const only = ref ? ctx.refs.resolve(ref, 'c') : null;
      const inputs = (await healthReport(ctx, deps)).inputs;
      const { plan, cards, userTarget } = await deps.plans.plan(ctx.userId, {
        inputs,
        ...(savingsRate !== undefined ? { savingsTargetPct: savingsRate } : {}),
        ...(monthlyIncome ? { monthlyIncome } : {}),
      });
      const currency = inputs.baseline.currency;
      const f = ctx.facts;
      const none: AdvisorValue = textValue(key(ADVISOR_VALUE_KEYS.none));

      const rows = plan.cards
        .map((result, i) => ({ result, card: cards[i] }))
        .filter(({ card }) => !only || card.id === only);

      const blocks: AdvisorBlock[] = [];
      const excluded = excludedNote(inputs.baseline.excludedCurrencies);
      const estimate = key(ADVISOR_NOTE_KEYS.spendingPlanEstimate);
      if (plan.monthlyIncome > 0) {
        const kpisId = f.blockId();
        blocks.push({
          id: kpisId,
          kind: 'kpis',
          title: key(ADVISOR_TITLE_KEYS.spendingPlan),
          note: excluded ?? estimate,
          items: [
            {
              label: key(ADVISOR_METRIC_KEYS.income),
              value: money(plan.monthlyIncome, currency),
            },
            {
              label: key(ADVISOR_METRIC_KEYS.plannedSavings),
              value: money(plan.savings, currency),
              tone: 'positive',
            },
            {
              label: key(ADVISOR_METRIC_KEYS.fixedPayments),
              value: money(plan.fixed, currency),
            },
            {
              label: key(ADVISOR_METRIC_KEYS.everydaySpending),
              value: money(plan.everyday, currency),
              tone: plan.feasible ? 'neutral' : 'negative',
            },
          ],
        });
        const health = plan.health;
        blocks.push({
          id: f.blockId(),
          kind: 'comparison',
          beforeLabel: key(ADVISOR_COMPARE_KEYS.now),
          afterLabel: key(ADVISOR_COMPARE_KEYS.plan),
          rows: [
            {
              key: 'savingsRate',
              label: key(ADVISOR_METRIC_KEYS.savingsRate),
              before:
                plan.currentSavingsRate === null
                  ? none
                  : percent(plan.currentSavingsRate),
              after: percent(plan.savingsRate),
              better: 'higher',
            },
            {
              key: 'everyday',
              label: key(ADVISOR_METRIC_KEYS.everydaySpending),
              before: money(plan.currentEveryday, currency),
              after: money(plan.everyday, currency),
              better: 'lower',
            },
            {
              key: 'health',
              label: key(ADVISOR_METRIC_KEYS.healthScore),
              before: health.now ? count(health.now.score, 'points') : none,
              after: health.ifFollowed
                ? count(health.ifFollowed.score, 'points')
                : none,
              better: 'higher',
            },
          ],
        });
      }
      if (rows.length > 0 && plan.monthlyIncome > 0) {
        blocks.push({
          id: f.blockId(),
          kind: 'table',
          title: key(ADVISOR_TITLE_KEYS.cardBudget),
          note: estimate,
          columns: [
            { key: 'card', label: key(ADVISOR_COLUMN_KEYS.card) },
            {
              key: 'average',
              label: key(ADVISOR_COLUMN_KEYS.average),
              align: 'right',
            },
            {
              key: 'fixed',
              label: key(ADVISOR_COLUMN_KEYS.fixedPayments),
              align: 'right',
            },
            {
              key: 'recommended',
              label: key(ADVISOR_COLUMN_KEYS.recommended),
              align: 'right',
            },
            {
              key: 'max',
              label: key(ADVISOR_COLUMN_KEYS.maxMonthly),
              align: 'right',
            },
          ],
          rows: rows.map(({ result, card }) => ({
            id: card.id,
            cells: {
              card: textValue(text(safeName(card.name, '—'))),
              average: money(result.currentMonthly, currency),
              fixed: money(result.fixedMonthly, currency),
              recommended: money(result.recommended, currency),
              max: money(result.maxMonthly, currency),
            },
            ...(result.currentMonthly > result.maxMonthly
              ? { tone: 'warning' as const }
              : {}),
          })),
        });
      }

      return {
        data: {
          currency,
          basis:
            'extrapolated from the averages of the last months of the user data; say it is an estimate',
          monthsOfData: inputs.baseline.monthsOfData,
          feasible: plan.feasible,
          ...(plan.monthlyIncome > 0
            ? {}
            : { noIncome: 'no income recorded: ask what they earn a month' }),
          monthlyIncome: f.money(plan.monthlyIncome, currency),
          incomeSource: monthlyIncome ? 'said by the user' : 'average',
          savingsRate: f.percent(plan.savingsRate),
          savingsSource:
            savingsRate !== undefined
              ? 'tried in this call'
              : plan.savingsSource,
          savedTarget: userTarget === null ? null : f.percent(userTarget),
          currentSavingsRate:
            plan.currentSavingsRate === null
              ? null
              : f.percent(plan.currentSavingsRate),
          maxSavingsRate: f.percent(plan.maxSavingsRate),
          monthlySavings: f.money(plan.savings, currency),
          fixedPayments: f.money(plan.fixed, currency),
          recurring: f.money(plan.recurringMonthly, currency),
          debtPayments: f.money(plan.monthlyDebtPayments, currency),
          everydayBudget: f.money(plan.everyday, currency),
          everydayNow: f.money(plan.currentEveryday, currency),
          ...(plan.cutNeeded > 0
            ? { cutNeeded: f.money(plan.cutNeeded, currency) }
            : { roomLeft: f.money(-plan.cutNeeded, currency) }),
          emergency: {
            monthsCovered:
              plan.emergency.months === null
                ? null
                : f.number(plan.emergency.months, 'months'),
            missingFor3Months: f.money(plan.emergency.gap, currency),
            monthsToReach:
              plan.emergency.monthsToTarget === null
                ? null
                : f.number(plan.emergency.monthsToTarget, 'months'),
          },
          health: {
            now: plan.health.now
              ? {
                  score: f.number(plan.health.now.score, 'points'),
                  level: plan.health.now.level,
                }
              : null,
            ifFollowed: plan.health.ifFollowed
              ? {
                  score: f.number(plan.health.ifFollowed.score, 'points'),
                  level: plan.health.ifFollowed.level,
                }
              : null,
          },
          cards: rows.map(({ result, card }) => ({
            ref: ctx.refs.ref('c', card.id),
            name: safeName(card.name, '—'),
            averageMonthly: f.money(result.currentMonthly, currency),
            fixedOnCard: f.money(result.fixedMonthly, currency),
            shareOfEveryday: f.percent(result.variableShare * 100),
            recommendedMonthly: f.money(result.recommended, currency),
            maxMonthly: f.money(result.maxMonthly, currency),
            maxLimitedBy:
              result.limitedBy === 'utilization'
                ? `${CARD_UTILIZATION_TARGET} % of the limit`
                : 'the everyday budget',
            limit: card.limit === null ? null : f.money(card.limit, currency),
          })),
          blocks: blocks.map((b) => b.id),
        },
        blocks,
      };
    },
  };
}
