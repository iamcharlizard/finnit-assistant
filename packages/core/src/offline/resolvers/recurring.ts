/**
 * Recurring payments answered on the device like the API answers them.
 * The API generates scheduled payments (occurrences) about two months
 * ahead; for dates it hasn't generated, the device shows the payment the
 * schedule gives with a virtual id (`v~<expense>~<day>`), and a change to
 * it reaches the server by its natural key (expense + schedule date).
 */
import { financedCharges, isScheduledByCharges } from '@finnit/rules/debt-ledger';
import { RecurringTrackingMode, type RecurringFrequency, type RecurringExpenseKind } from '@finnit/rules/enums';
import { dueDatesBetween, monthlyEquivalent, toDateOnly, type ScheduleRule } from '@finnit/rules/schedule';
import { loanDueDatesBetween, purchaseFinancingSchedule } from '@finnit/rules/loan-math';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { connection, num } from './finance';
import { dateOf, debtLedger, LocalNotFoundError, storedSchedule } from './debts';

/** The API's ValidationError, as a local error. */
export class LocalRuleError extends Error {
  constructor(
    message: string,
    readonly code = 'VALIDATION_ERROR',
  ) {
    super(message);
  }
}

const MAX_UPCOMING_RANGE_DAYS = 400;
const DAY_MS = 86_400_000;
const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

// ── Virtual occurrences ──────────────────────────────────────────────────

const VIRTUAL = 'v~';

/** The id of a scheduled payment the server hasn't generated yet. */
export const virtualOccurrenceId = (expenseId: string, dueDate: Date) =>
  `${VIRTUAL}${expenseId}~${dueDate.toISOString().slice(0, 10)}`;

export function parseVirtualId(id: string): { expenseId: string; dueDate: string } | null {
  if (!id.startsWith(VIRTUAL)) return null;
  const [expenseId, day] = id.slice(VIRTUAL.length).split('~');
  return expenseId && day ? { expenseId, dueDate: `${day}T00:00:00.000Z` } : null;
}

export function ruleOf(expense: Row): ScheduleRule {
  return {
    frequency: String(expense.frequency) as RecurringFrequency,
    interval: num(expense.interval) || 1,
    startDate: dateOf(expense.startDate)!,
    endDate: dateOf(expense.endDate),
  };
}

// ── Expenses ─────────────────────────────────────────────────────────────

export function mapExpense(row: Row) {
  const amount = num(row.amount);
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    trackingMode: row.trackingMode,
    frequency: row.frequency,
    interval: num(row.interval) || 1,
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    amount,
    isVariableAmount: Boolean(row.isVariableAmount),
    currency: row.currency,
    originalAmount: row.originalAmount === null || row.originalAmount === undefined ? null : num(row.originalAmount),
    originalCurrency: str(row.originalCurrency),
    accountId: str(row.accountId),
    categoryId: str(row.categoryId),
    debtId: str(row.debtId),
    merchantPattern: str(row.merchantPattern),
    installmentsTotal: row.installmentsTotal === null || row.installmentsTotal === undefined ? null : num(row.installmentsTotal),
    installmentsPaid: num(row.installmentsPaid),
    active: Boolean(row.active),
    notes: str(row.notes),
    nextDueDate: row.nextDueDate ?? null,
    essentialLevel: str(row.essentialLevel),
    essentialReason: str(row.essentialReason),
    monthlyCost: monthlyEquivalent(amount, String(row.frequency) as RecurringFrequency, num(row.interval) || 1),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapOccurrence(row: Row) {
  return {
    id: row.id,
    recurringExpenseId: row.recurringExpenseId,
    dueDate: row.dueDate,
    expectedAmount: num(row.expectedAmount),
    status: row.status,
    transactionId: str(row.transactionId),
    paidAt: row.paidAt ?? null,
    matchedBy: str(row.matchedBy),
  };
}

/** Debt of each expense's loan type (card purchases in installments are left out of the recurring screen). */
async function loanTypes(reader: Reader, expenses: Row[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (const e of expenses) {
    if (!e.debtId || out.has(String(e.debtId))) continue;
    out.set(String(e.debtId), str((await reader.get('Debt', String(e.debtId)))?.loanType));
  }
  return out;
}

async function userExpenses(
  reader: Reader,
  ctx: LocalContext,
  filter: { active?: boolean; kind?: unknown; trackingMode?: unknown; accountId?: unknown; excludeCardInstallments?: unknown },
): Promise<Row[]> {
  let rows = await reader.list('RecurringExpense', { userId: ctx.userId });
  if (filter.active !== undefined) rows = rows.filter((e) => Boolean(e.active) === filter.active);
  if (filter.kind) rows = rows.filter((e) => e.kind === filter.kind);
  if (filter.trackingMode) rows = rows.filter((e) => e.trackingMode === filter.trackingMode);
  if (filter.accountId) rows = rows.filter((e) => e.accountId === filter.accountId);
  if (filter.excludeCardInstallments) {
    const types = await loanTypes(reader, rows);
    rows = rows.filter((e) => !e.debtId || types.get(String(e.debtId)) !== 'card_installments');
  }
  return rows;
}

/**
 * Loans whose amount changes by date (purchase financing, personal loans
 * in installments): what each schedule date owes. Null: `amount` always.
 */
export async function loanAmounts(reader: Reader, expense: Row): Promise<Map<number, number> | null> {
  if (!expense.debtId) return null;
  const debt = await reader.get('Debt', String(expense.debtId));
  if (!debt) return null;
  const installmentAmount = debt.installmentAmount === null || debt.installmentAmount === undefined ? null : num(debt.installmentAmount);
  if (!isScheduledByCharges({ loanType: str(debt.loanType), installmentAmount })) return null;
  const ledger = await debtLedger(reader, debt);
  const charges = financedCharges({
    description: str(debt.description),
    startDate: dateOf(debt.startDate),
    principal: num(debt.principal),
    totalToRepay: debt.totalToRepay === null || debt.totalToRepay === undefined ? null : num(debt.totalToRepay),
    installmentsTotal: debt.installmentsTotal === null || debt.installmentsTotal === undefined ? null : num(debt.installmentsTotal),
    charges: ledger.charges.map((c) => ({
      id: c.id,
      date: dateOf(c.date)!,
      description: str(c.description),
      totalToRepay: num(c.totalToRepay),
      installments: c.installments === null || c.installments === undefined ? null : num(c.installments),
      installmentsPaid: num(c.installmentsPaid),
      firstPaymentDate: dateOf(c.firstPaymentDate),
      schedule: storedSchedule(ledger.schedules.get(c.id)),
    })),
  });
  return new Map(purchaseFinancingSchedule(ruleOf(expense), charges).map((s) => [s.dueDate.getTime(), s.amount]));
}

/** Whether the server generates occurrences for it (the API's syncOccurrences). */
async function generatesOccurrences(reader: Reader, expense: Row): Promise<boolean> {
  if (!expense.active || expense.trackingMode === RecurringTrackingMode.reminder) return false;
  // A card purchase in installments stores every installment itself.
  if (expense.kind === 'installment' && expense.debtId) {
    const debt = await reader.get('Debt', String(expense.debtId));
    if (debt?.loanType === 'card_installments') return false;
  }
  return true;
}

/**
 * The scheduled payments of a tracked expense in [from, to] the server
 * would generate and the device doesn't have: virtual ones.
 */
export async function missingOccurrences(
  reader: Reader,
  expense: Row,
  from: Date,
  to: Date,
  existing: Row[],
): Promise<{ id: string; dueDate: Date; expectedAmount: number }[]> {
  if (!(await generatesOccurrences(reader, expense))) return [];
  const have = new Set(existing.map((o) => dateOf(o.dueDate)!.getTime()));
  const moved = new Set(existing.flatMap((o) => (o.originalDueDate ? [dateOf(o.originalDueDate)!.getTime()] : [])));
  const amounts = await loanAmounts(reader, expense);
  // A loan scheduled by its charges: the dates its installments fall on.
  return loanDueDatesBetween(ruleOf(expense), amounts, from, to)
    .filter((date) => !moved.has(date.getTime()) && !have.has(date.getTime()))
    .map((dueDate) => ({
      id: virtualOccurrenceId(expense.id, dueDate),
      dueDate,
      expectedAmount: amounts?.get(dueDate.getTime()) ?? num(expense.amount),
    }));
}

/**
 * An occurrence by id, real or virtual (built from its expense's schedule
 * when the device doesn't have it yet).
 */
export async function occurrenceById(reader: Reader, ctx: LocalContext, id: string): Promise<{ occurrence: Row; expense: Row; virtual: boolean }> {
  const stored = await reader.get('RecurringOccurrence', id);
  const virtual = parseVirtualId(id);
  const expenseId = stored ? String(stored.recurringExpenseId) : virtual?.expenseId;
  const expense = expenseId ? await reader.get('RecurringExpense', expenseId) : null;
  if (!expense || expense.userId !== ctx.userId) throw new LocalNotFoundError('Recurring payment not found');
  if (expense.trackingMode === RecurringTrackingMode.reminder) {
    throw new LocalRuleError('Reminder-only expenses have no payment state');
  }
  if (stored) return { occurrence: stored, expense, virtual: false };
  const due = dateOf(virtual!.dueDate)!;
  const existing = await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id });
  const [candidate] = await missingOccurrences(reader, expense, due, due, existing);
  if (!candidate) throw new LocalNotFoundError('Recurring payment not found');
  const now = ctx.now.toISOString();
  return {
    occurrence: {
      id,
      recurringExpenseId: expense.id,
      dueDate: candidate.dueDate.toISOString(),
      originalDueDate: null,
      expectedAmount: candidate.expectedAmount,
      paidAmount: 0,
      status: 'upcoming',
      transactionId: null,
      paidAt: null,
      matchedBy: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    },
    expense,
    virtual: true,
  };
}

/** The natural key the server finds an occurrence by when the device's id is virtual. */
export const occurrenceKey = (occurrence: Row) => ({
  occurrenceId: occurrence.id,
  recurringExpenseId: occurrence.recurringExpenseId,
  scheduleDate: occurrence.originalDueDate ?? occurrence.dueDate,
});

// ── Queries ──────────────────────────────────────────────────────────────

const byName = (a: Row, b: Row) => String(a.name).localeCompare(String(b.name)) || a.id.localeCompare(b.id);

export const recurringQueries: Record<string, RootResolver> = {
  async recurringExpenses(args, ctx) {
    const rows = await userExpenses(readerOf(ctx), ctx, {
      active: args.active === undefined || args.active === null ? true : Boolean(args.active),
      kind: args.kind,
      trackingMode: args.trackingMode,
      accountId: args.accountId,
      excludeCardInstallments: args.excludeCardInstallments,
    });
    return connection(rows.sort(byName).map(mapExpense), args, 200);
  },

  async recurringExpense(args, ctx) {
    const row = await readerOf(ctx).get('RecurringExpense', String(args.id));
    if (!row || row.userId !== ctx.userId) throw new LocalNotFoundError('Recurring expense not found');
    return mapExpense(row);
  },

  async recurringExpenseOccurrences(args, ctx) {
    const reader = readerOf(ctx);
    const expense = await reader.get('RecurringExpense', String(args.recurringExpenseId));
    if (!expense || expense.userId !== ctx.userId) throw new LocalNotFoundError('Recurring expense not found');
    const from = args.from ? toDateOnly(new Date(String(args.from))).toISOString() : null;
    const to = args.to ? toDateOnly(new Date(String(args.to))).toISOString() : null;
    const rows = (await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id }))
      .filter((o) => (!from || String(o.dueDate) >= from) && (!to || String(o.dueDate) <= to))
      .sort((a, b) => String(b.dueDate).localeCompare(String(a.dueDate)));
    const out = [];
    for (const o of rows) {
      const charged = o.transactionId ? await reader.get('Transaction', String(o.transactionId)) : null;
      out.push({ ...mapOccurrence(o), chargedAmount: charged ? num(charged.amount) : null });
    }
    return out;
  },

  async upcomingPayments(args, ctx) {
    const reader = readerOf(ctx);
    const from = toDateOnly(new Date(String(args.from)));
    const to = toDateOnly(new Date(String(args.to)));
    if (to < from) throw new LocalRuleError('`to` must be on or after `from`');
    if (to.getTime() - from.getTime() > MAX_UPCOMING_RANGE_DAYS * DAY_MS) {
      throw new LocalRuleError(`The range cannot exceed ${MAX_UPCOMING_RANGE_DAYS} days`);
    }
    const expenses = await userExpenses(reader, ctx, {
      active: true,
      accountId: args.accountId,
      excludeCardInstallments: args.excludeCardInstallments,
    });
    type Payment = { dueDate: Date; expectedAmount: number; paidAmount?: number | null; occurrenceId: string | null; status: string | null; recurringExpense: ReturnType<typeof mapExpense>; transactionId?: string | null; paidAt?: unknown; matchedBy?: string | null; matchSuggestion?: unknown };
    const payments: Payment[] = [];
    let pendingMatches: Row[] | undefined;
    for (const expense of expenses) {
      const mapped = mapExpense(expense);
      if (expense.trackingMode === RecurringTrackingMode.reminder) {
        for (const dueDate of dueDatesBetween(ruleOf(expense), from, to)) {
          payments.push({ dueDate, expectedAmount: num(expense.amount), occurrenceId: null, status: null, recurringExpense: mapped });
        }
        continue;
      }
      const all = await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id });
      const matchOf = async (occurrenceId: string) => {
        const [match] = (pendingMatches ??= await reader.list('RecurringMatchSuggestion', { userId: ctx.userId, status: 'pending' })).filter(
          (m) => m.occurrenceId === occurrenceId,
        );
        if (!match) return null;
        const t = await reader.get('Transaction', String(match.transactionId));
        if (!t) return null;
        return {
          id: match.id,
          version: num(match.version) || 1,
          transactionId: t.id,
          date: t.txnDate,
          amount: num(t.amount),
          currency: String(t.currency),
          description: String(t.merchantName || t.description || ''),
          reason: String(match.reason),
        };
      };
      for (const o of all) {
        const due = dateOf(o.dueDate)!;
        if (due < from || due > to) continue;
        payments.push({
          dueDate: due,
          expectedAmount: num(o.expectedAmount),
          paidAmount: num(o.paidAmount ?? 0),
          occurrenceId: o.id,
          status: String(o.status),
          recurringExpense: mapped,
          transactionId: str(o.transactionId),
          paidAt: o.paidAt ?? null,
          matchedBy: str(o.matchedBy),
          matchSuggestion: o.transactionId || o.status === 'skipped' ? null : await matchOf(o.id),
        });
      }
      for (const v of await missingOccurrences(reader, expense, from, to, all)) {
        payments.push({ dueDate: v.dueDate, expectedAmount: v.expectedAmount, paidAmount: 0, occurrenceId: v.id, status: 'upcoming', recurringExpense: mapped });
      }
    }
    return payments
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime() || String(a.recurringExpense.name).localeCompare(String(b.recurringExpense.name)))
      .map((p) => ({ ...p, dueDate: p.dueDate.toISOString() }));
  },

  async recurringExpensesSummary(args, ctx) {
    const reader = readerOf(ctx);
    const expenses = await userExpenses(reader, ctx, { active: true, excludeCardInstallments: args.excludeCardInstallments });
    const accounts = new Map((await reader.list('Account', { userId: ctx.userId })).map((a) => [a.id, a]));
    const totals = new Map<string, number>();
    const byKind = new Map<string, { kind: RecurringExpenseKind; currency: string; count: number; monthlyCost: number }>();
    const byAccount = new Map<string, { accountId: string | null; accountName: string | null; currency: string; count: number; monthlyCost: number }>();
    for (const expense of expenses) {
      const cost = monthlyEquivalent(num(expense.amount), String(expense.frequency) as RecurringFrequency, num(expense.interval) || 1);
      const currency = String(expense.currency);
      totals.set(currency, (totals.get(currency) ?? 0) + cost);
      const kindKey = `${String(expense.kind)}:${currency}`;
      const kind = byKind.get(kindKey) ?? { kind: expense.kind as RecurringExpenseKind, currency, count: 0, monthlyCost: 0 };
      kind.count += 1;
      kind.monthlyCost += cost;
      byKind.set(kindKey, kind);
      const accountKey = `${str(expense.accountId) ?? 'none'}:${currency}`;
      const account = byAccount.get(accountKey) ?? {
        accountId: str(expense.accountId),
        accountName: expense.accountId ? str(accounts.get(String(expense.accountId))?.name) : null,
        currency,
        count: 0,
        monthlyCost: 0,
      };
      account.count += 1;
      account.monthlyCost += cost;
      byAccount.set(accountKey, account);
    }
    const round = (value: number) => Math.round(value * 100) / 100;
    const byCost = (a: { monthlyCost: number }, b: { monthlyCost: number }) => b.monthlyCost - a.monthlyCost;
    return {
      totals: [...totals].map(([currency, monthlyCost]) => ({ currency, monthlyCost: round(monthlyCost) })),
      byKind: [...byKind.values()].map((t) => ({ ...t, monthlyCost: round(t.monthlyCost) })).sort(byCost),
      byAccount: [...byAccount.values()].map((t) => ({ ...t, monthlyCost: round(t.monthlyCost) })).sort(byCost),
    };
  },
};
