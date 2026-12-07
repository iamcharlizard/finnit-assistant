/**
 * The dashboard's and analytics' figures answered on the device like the
 * API's ReportsService (and the bank connections' state, for "updated
 * …"), from the rows the device keeps. Days are UTC days, as the API counts
 * them (movements are stored at midnight UTC of their local day).
 */
import { compareMonthToDate } from '@finnit/rules/month-comparison';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { categoryIndex, countsInTotals, movedPurchaseIds, num } from './finance';
import { LocalRuleError } from './recurring';

const DAY_MS = 86_400_000;
const MAX_CASH_FLOW_DAYS = 92;
const AVERAGE_MONTH_DAYS = 30.44;

/** Midnight UTC of a YYYY-MM-DD day, or null. */
function parseDay(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

/** Confirmed income and expenses counted in totals, in [from, to). */
async function countedFlows(reader: Reader, ctx: LocalContext, from: Date | null, to: Date | null, types = ['income', 'expense']): Promise<Row[]> {
  const categories = await categoryIndex(ctx);
  const moved = await movedPurchaseIds(ctx);
  const lo = from?.toISOString();
  const hi = to?.toISOString();
  return (await reader.list('Transaction', { userId: ctx.userId })).filter(
    (t) =>
      types.includes(String(t.type)) &&
      !t.isPending &&
      !t.cancelledAt &&
      (!lo || String(t.txnDate) >= lo) &&
      (!hi || String(t.txnDate) < hi) &&
      countsInTotals(t, categories, moved),
  );
}

/** Months between the first movement and now, from 1 to 6. */
export function monthsOfData(first: string | null, now: Date): number {
  if (!first) return 1;
  const days = (now.getTime() - new Date(first).getTime()) / DAY_MS;
  return Math.min(6, Math.max(1, Math.ceil(days / AVERAGE_MONTH_DAYS)));
}

/** A month later in UTC, like `setMonth` on the API's (UTC) server. */
const addMonths = (date: Date, months: number) => {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
};

async function openBalance(reader: Reader, ctx: LocalContext) {
  const accounts = (await reader.list('Account', { userId: ctx.userId }))
    // Like the total balance on Inicio (and the API): accounts left out of it stay out.
    .filter((a) => !a.archived && a.includeInTotal !== false)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  return { accounts, balance: accounts.reduce((sum, a) => sum + num(a.balanceCurrent), 0) };
}

async function baseline(reader: Reader, ctx: LocalContext) {
  const { accounts, balance } = await openBalance(reader, ctx);
  const rows = await countedFlows(reader, ctx, addMonths(ctx.now, -6), null, ['income', 'expense']);
  const first = rows.reduce<string | null>((min, t) => (min === null || String(t.txnDate) < min ? String(t.txnDate) : min), null);
  const months = monthsOfData(first, ctx.now);
  const total = (type: string) => rows.filter((t) => t.type === type).reduce((sum, t) => sum + num(t.amount), 0);
  return {
    currentBalance: balance,
    monthlyIncome: total('income') / months,
    monthlyExpenses: total('expense') / months,
    monthsOfData: months,
    currency: accounts[0]?.currency ?? 'MXN',
  };
}

export const reportQueries: Record<string, RootResolver> = {
  async dailyCashFlow(args, ctx) {
    const start = parseDay(args.from);
    const end = parseDay(args.to);
    if (!start || !end || end < start) throw new LocalRuleError('Invalid date range');
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (days > MAX_CASH_FLOW_DAYS) throw new LocalRuleError(`The range can't be longer than ${MAX_CASH_FLOW_DAYS} days`);
    const byDay = new Map<string, { date: string; income: number; expenses: number }>();
    for (let i = 0; i < days; i++) {
      const date = new Date(start.getTime() + i * DAY_MS).toISOString().slice(0, 10);
      byDay.set(date, { date, income: 0, expenses: 0 });
    }
    for (const t of await countedFlows(readerOf(ctx), ctx, start, new Date(end.getTime() + DAY_MS))) {
      const day = byDay.get(String(t.txnDate).slice(0, 10));
      if (!day) continue;
      if (t.type === 'income') day.income += num(t.amount);
      else day.expenses += num(t.amount);
    }
    return [...byDay.values()];
  },

  async monthToDateComparison(args, ctx) {
    const end = parseDay(args.today);
    if (!end) throw new LocalRuleError('Invalid date');
    // From the 1st of the month before last (to know what comes monthly).
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 1));
    const rows = await countedFlows(readerOf(ctx), ctx, start, new Date(end.getTime() + DAY_MS));
    return compareMonthToDate(
      rows.map((t) => ({
        type: t.type === 'income' ? ('income' as const) : ('expense' as const),
        amount: num(t.amount),
        date: String(t.txnDate).slice(0, 10),
        aliasId: (t.aliasId as string | null | undefined) ?? null,
        merchantName: (t.merchantName as string | null | undefined) ?? null,
        description: (t.description as string | null | undefined) ?? null,
      })),
      String(args.today),
    );
  },

  cashFlowBaseline: (_args, ctx) => baseline(readerOf(ctx), ctx),

  async cashFlowProjection(args, ctx) {
    const monthsAhead = args.monthsAhead === undefined || args.monthsAhead === null ? 6 : num(args.monthsAhead);
    const { currentBalance, monthlyIncome, monthlyExpenses } = await baseline(readerOf(ctx), ctx);
    let projected = currentBalance;
    return Array.from({ length: monthsAhead }, (_, i) => {
      projected = projected + monthlyIncome - monthlyExpenses;
      return { date: addMonths(ctx.now, i + 1).toISOString(), projectedBalance: projected, description: `Month ${i + 1} projection` };
    });
  },

  async whatIfScenario(args, ctx) {
    const input = args.input as { scenarioName: string; monthlyIncome: number; monthlyExpenses: number; monthsToProject: number; startDate: string };
    const { balance } = await openBalance(readerOf(ctx), ctx);
    let current = balance;
    const net = num(input.monthlyIncome) - num(input.monthlyExpenses);
    const projections = Array.from({ length: num(input.monthsToProject) }, (_, i) => {
      current += net;
      return {
        date: addMonths(new Date(String(input.startDate)), i + 1).toISOString(),
        projectedBalance: current,
        description: `${input.scenarioName} - Month ${i + 1}`,
      };
    });
    return { scenarioName: input.scenarioName, projections, finalBalance: current, totalSavings: current - balance };
  },

  async bankConnections(_args, ctx) {
    const reader = readerOf(ctx);
    const connections = (await reader.list('BankConnection', { userId: ctx.userId })).sort((a, b) =>
      String(a.createdAt).localeCompare(String(b.createdAt)),
    );
    const money = (v: unknown) => (v === null || v === undefined ? null : num(v));
    return Promise.all(
      connections.map(async (row) => ({
        id: row.id,
        provider: row.provider,
        institution: row.institution ?? null,
        status: row.status,
        lastStatusCode: row.lastStatusCode ?? null,
        errorMessage: row.errorMessage ?? null,
        lastSyncedAt: row.lastSyncedAt ?? null,
        syncPaused: row.syncPausedAt !== null && row.syncPausedAt !== undefined,
        syncPausedAt: row.syncPausedAt ?? null,
        createdAt: row.createdAt,
        accounts: (await reader.list('LinkedAccount', { bankConnectionId: row.id }))
          .sort((a, b) => String(a.officialName ?? '').localeCompare(String(b.officialName ?? '')))
          .map((linked) => ({
            id: linked.id,
            accountId: linked.accountId ?? null,
            name: linked.officialName ?? null,
            mask: linked.mask ?? null,
            type: linked.type ?? null,
            currency: linked.currency ?? null,
            balance: money(linked.balance),
            creditLimit: money(linked.creditLimit),
            availableCredit: money(linked.availableCredit),
            balanceUpdatedAt: linked.balanceUpdatedAt ?? null,
          })),
      })),
    );
  },
};
