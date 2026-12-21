import { cents } from '@finnit/rules/advisor-math';
import type { HealthReport } from '../../financial-health/financial-health.service';
import { countedInTotalsWhere } from '../../categories/category-scope';
import { ToolInputError } from '../facts';
import { isPrivateMovement, safeName } from '../guardrails';
import { accountCatalog, categoryCatalog } from './movement-filters';
import { closestNames, matchName, normalizeName } from './name-match';
import type { ToolContext, ToolDeps } from './tool.types';

/** The tool that sets the simulation; its results carry the state. */
export const INCOME_SCENARIO_TOOL = 'set_income_scenario';
/** Changes one simulation may hold. */
export const MAX_INCOME_CHANGES = 6;
/** The months the average income is taken from (as the cash-flow baseline). */
const AVERAGE_MONTHS = 6;

/**
 * One change the user asked to simulate: an income source (a movement name,
 * a category or an account, as the user says it) at a new monthly amount,
 * or with `source` null the whole monthly income. 0 = it stops.
 */
export interface IncomeChange {
  source: string | null;
  monthlyAmount: number;
  /** 3 letters; the amount's currency as the user said it. */
  currency: string;
}

/**
 * The simulation a conversation is under: set with `set_income_scenario`
 * and kept in that tool's stored results, so it lasts for the conversation
 * (no table) until changed or cleared.
 */
export interface IncomeScenario {
  changes: IncomeChange[];
}

export interface ResolvedIncomeChange {
  change: IncomeChange;
  /** How the source was found; `none`: nothing recorded answers to it. */
  matchedBy: 'name' | 'category' | 'account' | 'none' | 'whole';
  /** Its monthly average now, primary currency (the whole income for `whole`). */
  current: number;
  /** The simulated monthly amount, primary currency. */
  simulated: number;
  movements: number;
  /** Private movements that weren't searched while the PIN is locked. */
  privateSkipped: number;
  /** Names the user has that look alike, when nothing matched. */
  suggestions: string[];
}

export interface ResolvedIncomeScenario {
  changes: ResolvedIncomeChange[];
  /** The monthly income now and in the simulation, primary currency. */
  currentIncome: number;
  monthlyIncome: number;
  currency: string;
  /** The DOF rate used to convert dollars, when any change needed it. */
  rate: { date: string; rate: number } | null;
}

const isChange = (value: unknown): value is IncomeChange => {
  const c = value as IncomeChange | null;
  return (
    !!c &&
    (c.source === null || typeof c.source === 'string') &&
    typeof c.monthlyAmount === 'number' &&
    Number.isFinite(c.monthlyAmount) &&
    c.monthlyAmount >= 0 &&
    typeof c.currency === 'string'
  );
};

/** A stored scenario read back; anything malformed → null. */
export function parseIncomeScenario(value: unknown): IncomeScenario | null {
  const changes = (value as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(changes)) return null;
  const valid = changes.filter(isChange).slice(0, MAX_INCOME_CHANGES);
  return { changes: valid };
}

/**
 * The scenario in force in a conversation: the state the latest successful
 * `set_income_scenario` result stored (an empty one means it was cleared).
 */
export function scenarioFromHistory(
  messages: { parts: unknown }[],
): IncomeScenario | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const turns = Array.isArray(messages[i].parts)
      ? (messages[i].parts as { parts?: unknown }[])
      : [];
    for (let t = turns.length - 1; t >= 0; t--) {
      const parts = Array.isArray(turns[t]?.parts)
        ? (turns[t].parts as {
            type?: string;
            name?: string;
            isError?: boolean;
            content?: { scenario?: unknown };
          }[])
        : [];
      for (let p = parts.length - 1; p >= 0; p--) {
        const part = parts[p];
        if (
          part?.type === 'tool_result' &&
          part.name === INCOME_SCENARIO_TOOL &&
          !part.isError
        ) {
          const scenario = parseIncomeScenario(part.content?.scenario);
          return scenario?.changes.length ? scenario : null;
        }
      }
    }
  }
  return null;
}

/** The same source (accents and case aside), or both the whole income. */
export const sameSource = (a: string | null, b: string | null) =>
  a === null || b === null ? a === b : normalizeName(a) === normalizeName(b);

/**
 * A change added to a scenario: it replaces one for the same source; the
 * whole income replaces every other change, and a source drops it.
 */
export function withChange(
  scenario: IncomeScenario | null,
  change: IncomeChange,
): IncomeScenario {
  const kept = (scenario?.changes ?? []).filter((c) =>
    change.source === null
      ? false
      : c.source !== null && !sameSource(c.source, change.source),
  );
  if (kept.length >= MAX_INCOME_CHANGES) {
    throw new ToolInputError(
      `a simulation holds at most ${MAX_INCOME_CHANGES} changes`,
    );
  }
  return { changes: [...kept, change] };
}

const scenarioKey = (scenario: IncomeScenario | null | undefined) =>
  scenario?.changes.length ? JSON.stringify(scenario.changes) : '';

/** Money from one currency to the primary one, at the DOF rate (MXN/USD only). */
async function convert(
  ctx: ToolContext,
  deps: ToolDeps,
  amount: number,
  from: string,
  to: string,
): Promise<{ amount: number; rate: { date: string; rate: number } | null }> {
  if (from === to || amount === 0) return { amount, rate: null };
  const pair = [from, to].sort().join('/');
  if (pair !== 'MXN/USD') {
    throw new ToolInputError(
      `only MXN and USD amounts can be simulated; ask the user for the amount in ${to}`,
    );
  }
  const found = await ctx.memo('scenario-rate', () =>
    deps.rates.rateOn('dof', ctx.today),
  );
  if (!found) {
    throw new ToolInputError(
      `no exchange rate is available now; ask the user for the amount in ${to}`,
    );
  }
  const value = from === 'USD' ? amount * found.rate : amount / found.rate;
  return {
    amount: cents(value),
    rate: { date: found.date, rate: found.rate },
  };
}

/**
 * The monthly average of the income a name points to, primary currency,
 * over the months the cash-flow baseline averages: by movement name first,
 * then category, then account. Private movements aren't searched while the
 * PIN is locked.
 */
async function sourceAverage(
  ctx: ToolContext,
  deps: ToolDeps,
  source: string,
  currency: string,
  monthsOfData: number,
): Promise<
  Pick<
    ResolvedIncomeChange,
    'matchedBy' | 'current' | 'movements' | 'privateSkipped' | 'suggestions'
  >
> {
  const since = new Date();
  since.setMonth(since.getMonth() - AVERAGE_MONTHS);
  const rows = await ctx.memo('scenario-income-rows', () =>
    deps.prisma.transaction.findMany({
      where: {
        userId: ctx.userId,
        type: 'income',
        currency,
        isPending: false,
        cancelledAt: null,
        txnDate: { gte: since },
        AND: [countedInTotalsWhere()],
      },
      select: {
        amount: true,
        categoryId: true,
        accountId: true,
        aliasName: true,
        merchantName: true,
        description: true,
        isPrivate: true,
        alias: {
          select: { displayName: true, isPrivate: true, isProtected: true },
        },
      },
    }),
  );
  let privateSkipped = 0;
  const visible = rows.filter((row) => {
    const hidden = !ctx.privacyUnlocked && isPrivateMovement(row);
    if (hidden) privateSkipped++;
    return !hidden;
  });
  const average = (picked: typeof rows) =>
    cents(
      picked.reduce((s, r) => s + Number(r.amount), 0) /
        Math.max(1, monthsOfData),
    );

  const term = normalizeName(source);
  const byName = visible.filter((row) =>
    [row.aliasName, row.alias?.displayName, row.merchantName, row.description]
      .filter((t): t is string => Boolean(t))
      .some((t) => term && normalizeName(t).includes(term)),
  );
  if (byName.length) {
    return {
      matchedBy: 'name',
      current: average(byName),
      movements: byName.length,
      privateSkipped,
      suggestions: [],
    };
  }
  const categories = await categoryCatalog(deps, ctx);
  const category = matchName(source, categories.items);
  if (category.ids.length) {
    const ids = new Set(categories.withChildren(category.ids));
    const picked = visible.filter((r) => r.categoryId && ids.has(r.categoryId));
    if (picked.length) {
      return {
        matchedBy: 'category',
        current: average(picked),
        movements: picked.length,
        privateSkipped,
        suggestions: [],
      };
    }
  }
  const accounts = await accountCatalog(deps, ctx);
  const account = matchName(source, accounts);
  if (account.ids.length) {
    const ids = new Set(account.ids);
    const picked = visible.filter((r) => ids.has(r.accountId));
    if (picked.length) {
      return {
        matchedBy: 'account',
        current: average(picked),
        movements: picked.length,
        privateSkipped,
        suggestions: [],
      };
    }
  }
  return {
    matchedBy: 'none',
    current: 0,
    movements: 0,
    privateSkipped,
    suggestions: [
      ...closestNames(source, categories.items, 3),
      ...closestNames(source, accounts, 2),
    ].map((n) => safeName(n)),
  };
}

/** The actual health report (no simulation), computed once per turn. */
export function actualHealthReport(
  ctx: ToolContext,
  deps: ToolDeps,
): Promise<HealthReport> {
  return ctx.memo('health', () => deps.health.compute(ctx.userId, ctx.today));
}

/** A scenario's changes worked out against the user's averages (once per turn). */
export function resolveIncomeScenario(
  ctx: ToolContext,
  deps: ToolDeps,
  scenario: IncomeScenario,
): Promise<ResolvedIncomeScenario> {
  return ctx.memo(`scenario:${scenarioKey(scenario)}`, async () => {
    const { baseline } = (await actualHealthReport(ctx, deps)).inputs;
    const currency = baseline.currency;
    let rate: ResolvedIncomeScenario['rate'] = null;
    const changes: ResolvedIncomeChange[] = [];
    for (const change of scenario.changes) {
      const converted = await convert(
        ctx,
        deps,
        change.monthlyAmount,
        change.currency,
        currency,
      );
      rate = converted.rate ?? rate;
      if (change.source === null) {
        changes.push({
          change,
          matchedBy: 'whole',
          current: cents(baseline.monthlyIncome),
          simulated: converted.amount,
          movements: 0,
          privateSkipped: 0,
          suggestions: [],
        });
        continue;
      }
      const found = await sourceAverage(
        ctx,
        deps,
        change.source,
        currency,
        baseline.monthsOfData,
      );
      changes.push({ change, ...found, simulated: converted.amount });
    }
    const whole = changes.find((c) => c.matchedBy === 'whole');
    const monthlyIncome = whole
      ? whole.simulated
      : cents(
          Math.max(
            0,
            changes.reduce(
              (total, c) => total - c.current + c.simulated,
              baseline.monthlyIncome,
            ),
          ),
        );
    return {
      changes,
      currentIncome: cents(baseline.monthlyIncome),
      monthlyIncome,
      currency,
      rate,
    };
  });
}

/**
 * The health report every income-based tool reads: under the conversation's
 * simulation when there is one (and then the tool's blocks are marked
 * simulated), else the actual one. Once per turn and scenario.
 */
export async function scenarioHealthReport(
  ctx: ToolContext,
  deps: ToolDeps,
): Promise<HealthReport> {
  const scenario = ctx.scenario?.value;
  if (!scenario?.changes.length) return actualHealthReport(ctx, deps);
  if (ctx.call) ctx.call.simulated = true;
  const resolved = await resolveIncomeScenario(ctx, deps, scenario);
  return ctx.memo(`health:${scenarioKey(scenario)}`, () =>
    deps.health.compute(ctx.userId, ctx.today, {
      monthlyIncome: resolved.monthlyIncome,
    }),
  );
}
