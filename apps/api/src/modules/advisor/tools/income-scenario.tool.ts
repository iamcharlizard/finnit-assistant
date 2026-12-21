import type { AdvisorBlock, AdvisorValue } from '@finnit/rules/advisor-blocks';
import { cents } from '@finnit/rules/advisor-math';
import type { HealthReport } from '../../financial-health/financial-health.service';
import { ToolInputError } from '../facts';
import { safeName } from '../guardrails';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_COMPARE_KEYS,
  ADVISOR_METRIC_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { count, key, money, percent, text, textValue } from './common';
import {
  INCOME_SCENARIO_TOOL,
  actualHealthReport,
  resolveIncomeScenario,
  sameSource,
  withChange,
  type IncomeScenario,
} from './income-scenario';
import { oneOf, optionalNumber, optionalString } from './input';
import { objectSchema, type AdvisorTool, type ToolDeps } from './tool.types';

const ACTIONS = ['set', 'remove', 'clear'] as const;
const MAX_AMOUNT = 1_000_000_000;

/** What a month looks like with a monthly income (other figures as they are). */
function monthOf(report: HealthReport, monthlyIncome: number) {
  const { baseline, liquidBalance, projection } = report.inputs;
  const net = cents(monthlyIncome - baseline.monthlyExpenses);
  return {
    income: cents(monthlyIncome),
    expenses: cents(baseline.monthlyExpenses),
    net,
    savingsRate:
      monthlyIncome > 0 ? Math.round((net / monthlyIncome) * 1000) / 10 : null,
    lowestBalance: cents(projection.minBalance),
    /** Months the liquid money covers the gap; null without one. */
    monthsCovered:
      net < 0 ? Math.round((liquidBalance / -net) * 10) / 10 : null,
    health: report.result.score,
  };
}

/**
 * "¿Y si Howdy me paga 4,000 USD en vez de 4,500?", "¿si perdiera mi
 * trabajo?": sets the income the rest of the conversation works with. Each
 * change is an income source (by movement name, category or account) at a
 * new monthly amount, dollars converted at the DOF rate; the tool answers
 * with the month now vs simulated. Kept in this tool's stored result, so
 * it lasts until changed or cleared; the user's data never changes.
 */
export function incomeScenarioTool(deps: ToolDeps): AdvisorTool {
  return {
    name: INCOME_SCENARIO_TOOL,
    description:
      'Simulates a different income for the rest of the conversation ("what if X pays me 4,000 USD instead of 4,500", "if I lost my job", "without my freelance income"). action set (default): source = the income as the user names it (a movement name like the payer, a category or an account; omit it for the whole monthly income) at monthlyAmount (what it will be a month; 0 = it stops) in currency (MXN or USD, default the primary currency; dollars are converted at the DOF rate). action remove: drop the change for source. action clear: back to the actual income. Changes add up (one per source). Answers the month now vs simulated: income, expenses, what is left, savings rate, lowest balance in 45 days, months the money lasts with a gap, health score. While a simulation is active, every tool that uses income (health, cash flow, spending plan, affordability, emergency fund, cash crunch, debts, goals) works with it and its blocks are marked as simulated. Call it alone, before those tools. If a source matched nothing (matchedBy none), ask the user which income they mean before going on.',
    parameters: objectSchema({
      action: { type: 'string', enum: [...ACTIONS] },
      source: {
        type: 'string',
        description:
          'The income as the user names it (payer, category or account); omit for the whole monthly income',
      },
      monthlyAmount: {
        type: 'number',
        minimum: 0,
        description: 'What it will be a month; 0 = it stops',
      },
      currency: {
        type: 'string',
        enum: ['MXN', 'USD'],
        description: 'The amount currency; default the primary one',
      },
    }),
    async run(ctx, input) {
      const action = oneOf(input, 'action', ACTIONS, 'set');
      const rawSource = optionalString(input, 'source')?.trim();
      const source = rawSource ? rawSource.slice(0, 80) : null;
      const actual = await actualHealthReport(ctx, deps);
      const primary = actual.inputs.baseline.currency;
      const holder = ctx.scenario ?? { value: null };
      const before = holder.value;

      let next: IncomeScenario;
      if (action === 'clear') next = { changes: [] };
      else if (action === 'remove') {
        next = {
          changes: (before?.changes ?? []).filter(
            (c) => !sameSource(c.source, source),
          ),
        };
      } else {
        const monthlyAmount = optionalNumber(input, 'monthlyAmount', {
          min: 0,
          max: MAX_AMOUNT,
        });
        if (monthlyAmount === undefined) {
          throw new ToolInputError('monthlyAmount is required to set a change');
        }
        const currency = (
          optionalString(input, 'currency') ?? primary
        ).toUpperCase();
        next = withChange(before, { source, monthlyAmount, currency });
      }
      holder.value = next.changes.length ? next : null;
      if (ctx.scenario) ctx.scenario.value = holder.value;

      const f = ctx.facts;
      if (!next.changes.length) {
        return {
          data: {
            scenario: next,
            active: false,
            note: 'The simulation was cleared: figures are the actual ones again.',
          },
        };
      }

      const resolved = await resolveIncomeScenario(ctx, deps, next);
      const simulatedReport = await deps.health.compute(ctx.userId, ctx.today, {
        monthlyIncome: resolved.monthlyIncome,
      });
      const now = monthOf(actual, resolved.currentIncome);
      const sim = monthOf(simulatedReport, resolved.monthlyIncome);
      const none: AdvisorValue = textValue(key(ADVISOR_VALUE_KEYS.none));
      const pct = (v: number | null) => (v === null ? none : percent(v));
      const months = (v: number | null) =>
        v === null ? none : count(v, 'months');

      const changeName = (s: string | null) =>
        s === null ? key(ADVISOR_METRIC_KEYS.income) : text(safeName(s, '—'));
      const table: AdvisorBlock = {
        id: f.blockId(),
        kind: 'table',
        title: key(ADVISOR_TITLE_KEYS.incomeChanges),
        ...(resolved.rate
          ? { note: key(ADVISOR_NOTE_KEYS.scenarioRateDof) }
          : {}),
        columns: [
          { key: 'source', label: key(ADVISOR_COLUMN_KEYS.incomeSource) },
          {
            key: 'current',
            label: key(ADVISOR_COLUMN_KEYS.current),
            align: 'right',
          },
          {
            key: 'simulated',
            label: key(ADVISOR_COLUMN_KEYS.simulated),
            align: 'right',
          },
        ],
        rows: resolved.changes.map((c, i) => ({
          id: `s${i + 1}`,
          cells: {
            source: textValue(changeName(c.change.source)),
            current: money(c.current, primary),
            simulated: money(c.simulated, primary),
          },
        })),
      };
      const comparison: AdvisorBlock = {
        id: f.blockId(),
        kind: 'comparison',
        title: key(ADVISOR_TITLE_KEYS.incomeScenario),
        note: key(ADVISOR_NOTE_KEYS.incomeScenario),
        beforeLabel: key(ADVISOR_COMPARE_KEYS.now),
        afterLabel: key(ADVISOR_COMPARE_KEYS.simulated),
        rows: [
          {
            key: 'income',
            label: key(ADVISOR_METRIC_KEYS.income),
            before: money(now.income, primary),
            after: money(sim.income, primary),
            better: 'higher',
          },
          {
            key: 'expenses',
            label: key(ADVISOR_METRIC_KEYS.expenses),
            before: money(now.expenses, primary),
            after: money(sim.expenses, primary),
            better: 'lower',
          },
          {
            key: 'net',
            label: key(ADVISOR_METRIC_KEYS.net),
            before: money(now.net, primary),
            after: money(sim.net, primary),
            better: 'higher',
          },
          {
            key: 'savingsRate',
            label: key(ADVISOR_METRIC_KEYS.savingsRate),
            before: pct(now.savingsRate),
            after: pct(sim.savingsRate),
            better: 'higher',
          },
          {
            key: 'lowestBalance',
            label: key(ADVISOR_METRIC_KEYS.lowestBalance),
            before: money(now.lowestBalance, primary),
            after: money(sim.lowestBalance, primary),
            better: 'higher',
          },
          {
            key: 'monthsCovered',
            label: key(ADVISOR_METRIC_KEYS.monthsCovered),
            before: months(now.monthsCovered),
            after: months(sim.monthsCovered),
            better: 'higher',
          },
          {
            key: 'health',
            label: key(ADVISOR_METRIC_KEYS.healthScore),
            before: count(now.health, 'points'),
            after: count(sim.health, 'points'),
            better: 'higher',
          },
        ],
      };

      const factMonth = (m: ReturnType<typeof monthOf>) => ({
        income: f.money(m.income, primary),
        expenses: f.money(m.expenses, primary),
        leftOver: f.money(m.net, primary),
        ...(m.savingsRate === null
          ? {}
          : { savingsRate: f.percent(m.savingsRate) }),
        lowestBalance45Days: f.money(m.lowestBalance, primary),
        ...(m.monthsCovered === null
          ? {}
          : { monthsMoneyLasts: f.number(m.monthsCovered, 'months') }),
        healthScore: f.number(m.health, 'points'),
      });
      return {
        data: {
          // The state the rest of the conversation reads back: keep as is.
          scenario: next,
          active: true,
          currency: primary,
          changes: resolved.changes.map((c) => ({
            source:
              c.change.source === null
                ? 'whole income'
                : safeName(c.change.source),
            matchedBy: c.matchedBy,
            ...(c.matchedBy === 'none'
              ? {
                  note: 'no recorded income answers to this name: ask the user which one they mean, or whether it is a new income',
                  suggestions: c.suggestions,
                }
              : {}),
            movements: c.movements,
            ...(c.privateSkipped
              ? { privateMovementsNotSearched: c.privateSkipped }
              : {}),
            currentMonthly: f.money(c.current, primary),
            simulatedMonthly: f.money(c.simulated, primary),
            ...(c.change.currency !== primary
              ? { asSaid: f.money(c.change.monthlyAmount, c.change.currency) }
              : {}),
          })),
          ...(resolved.rate
            ? {
                exchangeRate: f.number(resolved.rate.rate, 'mxnPerUsd'),
                exchangeRateDate: f.date(resolved.rate.date),
              }
            : {}),
          now: factMonth(now),
          simulated: factMonth(sim),
          note: 'Averages of the last months with this income; expenses stay as they are. Tell the user these are simulated figures and their data did not change.',
          blocks: [comparison.id, table.id],
        },
        blocks: [comparison, table],
      };
    },
  };
}
