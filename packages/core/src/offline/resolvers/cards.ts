/**
 * Credit cards answered on the device like the API's CreditCardsService
 * (cycles, what each cut-off owes, credit usage) and the account balance
 * history like AccountsService, with the same rules (`@finnit/rules`).
 */
import { appliedEffect, effectOf, notCounted } from '@finnit/rules/balance-effect';
import {
  addDayKeys,
  combineBalances,
  dailyBalances,
  daysInRange,
  firstCompleteDay,
  mainCurrency,
  type DayMovements,
} from '@finnit/rules/balance-history';
import { creditUsage, cycleInstallments, type InstallmentPlan } from '@finnit/rules/card-installments';
import {
  addDays,
  cycleFigures,
  cycleOf,
  cyclesBefore,
  interestEstimate,
  payingCycle,
  statementOn,
  type CardTerms,
  type CycleDates,
  type CycleMovement,
  type StatementFigures,
} from '@finnit/rules/credit-card-cycle';

import { dayKeyOf } from '../../finance/dates';
import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError } from './debts';
import { num } from './finance';
import { LocalRuleError } from './recurring';

const INTEREST_CATEGORY_KEY = 'categories.fees.interest';
const BALANCE_HISTORY_MAX_DAYS = 366;
const dayOf = (value: unknown) => String(value).slice(0, 10);
const dateOf = (day: string) => `${day}T00:00:00.000Z`;
const optionalNum = (v: unknown) => (v === null || v === undefined ? null : num(v));

interface CardContext {
  id: string;
  name: string;
  currency: string;
  balance: number;
  terms: CardTerms;
  interestRateAnnual: number | null;
  connected: boolean;
  bankDifferenceId: string | null;
}

async function requireAccount(reader: Reader, ctx: LocalContext, id: string): Promise<Row> {
  const account = await reader.get('Account', id);
  if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Account not found');
  return account;
}

/** The user's credit card with terms, or null (another account, or no cut-off yet). */
async function cardOf(reader: Reader, ctx: LocalContext, accountId: string): Promise<CardContext | null> {
  const account = await requireAccount(reader, ctx, accountId);
  if (account.type !== 'credit') return null;
  const [terms] = await reader.list('CreditCardTerms', { accountId });
  if (!terms) return null;
  const linked = await reader.list('LinkedAccount', { accountId });
  return {
    id: account.id,
    name: String(account.name),
    currency: String(account.currency),
    balance: num(account.balanceCurrent),
    terms: { statementDay: num(terms.statementDay), paymentDueDay: num(terms.paymentDueDay) },
    interestRateAnnual: optionalNum(terms.interestRateAnnual),
    connected: linked.length > 0,
    bankDifferenceId: (account.bankDifferenceTransactionId as string | null | undefined) ?? null,
  };
}

/** Card purchases in installments on this card, as the cycles take them. */
async function cardPlans(reader: Reader, ctx: LocalContext, cardId: string) {
  const debts = (await reader.list('Debt', { userId: ctx.userId, linkedAccountId: cardId, loanType: 'card_installments' })).filter(
    (d) => d.startDate && d.installmentsTotal !== null && d.installmentsTotal !== undefined,
  );
  return Promise.all(
    debts.map(async (debt) => {
      const [expense] = await reader.list('RecurringExpense', { debtId: debt.id });
      const occurrences = expense
        ? (await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id }))
            .filter((o) => o.status !== 'skipped')
            .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
        : [];
      const purchase = debt.purchaseTransactionId ? await reader.get('Transaction', String(debt.purchaseTransactionId)) : null;
      // Paso a meses: the bank's credit that reversed the purchase.
      const reversal = debt.reversalTransactionId ? await reader.get('Transaction', String(debt.reversalTransactionId)) : null;
      return { debt, expense: expense ?? null, occurrences, purchase, reversal };
    }),
  );
}

/** The API's CreditCardsService.figures: each cycle's numbers, in the order given. */
async function figures(reader: Reader, ctx: LocalContext, card: CardContext, cycles: CycleDates[], today: string) {
  if (cycles.length === 0) return [];
  const oldest = cycles.reduce((min, c) => (c.periodStart < min ? c.periodStart : min), cycles[0]!.periodStart);
  const newestCut = cycles.reduce((max, c) => (c.statementDate > max ? c.statementDate : max), cycles[0]!.statementDate);

  const rows = (await reader.list('Transaction', { accountId: card.id })).filter((t) => dayOf(t.txnDate) >= oldest);
  const cuts = new Set(cycles.map((c) => c.statementDate));
  const statements = (await reader.list('StatementImport', { accountId: card.id, status: 'confirmed' }))
    .filter((s) => s.statementDate && cuts.has(dayOf(s.statementDate)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const interestCategory = (await reader.list('Category', { key: INTEREST_CATEGORY_KEY })).find((c) => c.userId === null || c.userId === undefined);
  const plans = await cardPlans(reader, ctx, card.id);

  // Installments of this card's MSI plans (recurring expenses) not paid by a movement yet.
  const installmentExpenses = (await reader.list('RecurringExpense', { userId: ctx.userId, accountId: card.id, kind: 'installment' }));
  const installments: { dueDate: string; expectedAmount: number; debtId: string | null }[] = [];
  for (const expense of installmentExpenses) {
    for (const o of await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id })) {
      const due = dayOf(o.dueDate);
      if (o.transactionId || (o.status !== 'upcoming' && o.status !== 'missed')) continue;
      if (due < oldest || due > newestCut) continue;
      installments.push({ dueDate: due, expectedAmount: num(o.expectedAmount), debtId: (expense.debtId as string | null) ?? null });
    }
  }

  const installmentPlans: InstallmentPlan[] = plans.map(({ debt, occurrences, purchase, reversal }) => ({
    debtId: debt.id,
    name: String(debt.name),
    purchaseDay: dayOf(debt.startDate),
    count: num(debt.installmentsTotal),
    totalToRepay: num(debt.totalToRepay ?? debt.principal),
    installmentAmount: num(debt.installmentAmount ?? 0),
    // A standalone plan the user put in the balance counts like its purchase.
    purchaseChargedOn: purchase ? dayOf(purchase.txnDate) : debt.cardBalanceFrom ? dayOf(debt.cardBalanceFrom) : null,
    // The bank's reversal when it moved to installments (not cancelled).
    purchaseReversedOn: reversal && !reversal.cancelledAt ? dayOf(reversal.txnDate) : null,
    schedule: occurrences.map((o) => ({ day: dayOf(o.dueDate), amount: num(o.expectedAmount) })),
  }));

  // A purchase's reversal (paso a meses) is no payment to the card.
  const reversalIds = new Set(plans.flatMap(({ reversal }) => (reversal ? [reversal.id] : [])));
  const movements: CycleMovement[] = rows.map((row) => ({
    day: dayOf(row.txnDate),
    effect: appliedEffect(
      effectOf({ type: row.type as 'expense', amount: num(row.amount), balanceEffect: row.balanceEffect as number | null }),
      notCounted({ isPending: Boolean(row.isPending), cancelledAt: (row.cancelledAt as string | null) ?? null }),
    ),
    notPayment: row.id === card.bankDifferenceId || reversalIds.has(row.id),
  }));
  const statementByCut = new Map<string, StatementFigures>();
  for (const s of statements) {
    const cut = dayOf(s.statementDate);
    if (statementByCut.has(cut)) continue;
    statementByCut.set(cut, {
      statementDate: cut,
      periodStart: s.periodStart ? dayOf(s.periodStart) : null,
      paymentDueDate: s.paymentDueDate ? dayOf(s.paymentDueDate) : null,
      statementBalance: optionalNum(s.statementBalance),
      noInterestPayment: optionalNum(s.noInterestPayment),
      minimumPayment: optionalNum(s.minimumPayment),
    });
  }
  const interestDays = new Set(
    interestCategory ? rows.filter((r) => r.type === 'expense' && r.categoryId === interestCategory.id).map((r) => dayOf(r.txnDate)) : [],
  );

  return cycles.map((dates) => {
    const ofCycle = cycleInstallments(installmentPlans, card.terms, dates);
    const pending = installments
      .filter((o) => o.dueDate >= dates.periodStart && o.dueDate <= dates.statementDate && !ofCycle.inBalance.has(o.debtId ?? ''))
      .reduce((sum, o) => sum + o.expectedAmount, 0);
    const f = cycleFigures(dates, {
      today,
      currentBalance: card.balance,
      movements,
      pendingInstallments: pending,
      deferredInstallments: ofCycle.deferred,
      installmentsInCycle: ofCycle.inCycle,
      installmentBalance: ofCycle.balance,
      statement: statementByCut.get(dates.statementDate) ?? null,
    });
    const following = cycleOf(statementOn(addDays(f.statementDate, 1), card.terms), card.terms);
    const interestRecorded = [...interestDays].some((day) => day > f.paymentDueDate && day <= following.statementDate);
    const askInterest = !card.connected && f.status === 'unpaid';
    return {
      id: `${card.id}:${f.statementDate}`,
      accountId: card.id,
      periodStart: dateOf(f.periodStart),
      statementDate: dateOf(f.statementDate),
      paymentDueDate: dateOf(f.paymentDueDate),
      balanceAtStatement: f.balanceAtStatement,
      pendingInstallments: f.pendingInstallments,
      deferredInstallments: f.deferredInstallments,
      installmentsInCycle: f.installmentsInCycle,
      installmentBalance: f.installmentBalance,
      cashBalance: f.cashBalance,
      installments: ofCycle.rows,
      noInterestPayment: f.noInterestPayment,
      minimumPayment: f.minimumPayment,
      paid: f.paid,
      remaining: f.remaining,
      status: f.status,
      fromStatement: f.fromStatement,
      connected: card.connected,
      interestEstimate: askInterest ? interestEstimate(f.remaining, card.interestRateAnnual, f.paymentDueDate, following.statementDate) : null,
      interestRecorded,
      interestCategoryId: interestCategory?.id ?? null,
      interestRateAnnual: card.interestRateAnnual,
      currency: card.currency,
    };
  });
}

/** The API's balanceHistory: each day's opening and closing balance, worked back from today's. */
async function balanceHistory(reader: Reader, ctx: LocalContext, accountId: string, fromArg: unknown, toArg: unknown) {
  const account = await requireAccount(reader, ctx, accountId);
  const from0 = dayKeyOf(String(fromArg));
  const requestedTo = dayKeyOf(String(toArg));
  const to = requestedTo > ctx.today ? ctx.today : requestedTo;
  const span = daysInRange(from0, to);
  if (span === 0) throw new LocalRuleError('The first day must not be after the last');
  if (span > BALANCE_HISTORY_MAX_DAYS) throw new LocalRuleError(`At most ${BALANCE_HISTORY_MAX_DAYS} days at a time`);
  const range = Array.from({ length: span }, (_, i) => addDayKeys(to, -i));
  const from = range.at(-1)!;

  const all = await reader.list('Transaction', { accountId: account.id });
  const byDay = new Map<string, DayMovements>();
  for (const t of all) {
    if (t.isPending || t.cancelledAt || dayOf(t.txnDate) < from) continue;
    const effect = effectOf({ type: t.type as 'expense', amount: num(t.amount), balanceEffect: t.balanceEffect as number | null });
    const day = dayOf(t.txnDate);
    const moves = byDay.get(day) ?? { inflow: 0, outflow: 0, count: 0 };
    if (effect > 0) moves.inflow += effect;
    else moves.outflow += effect;
    moves.count += 1;
    byDay.set(day, moves);
  }
  const linked = await reader.list('LinkedAccount', { accountId: account.id });
  const imported = all.filter((t) => t.source !== 'manual').map((t) => dayOf(t.txnDate)).sort();
  const unknown = all.filter((t) => t.balanceEffect === null || t.balanceEffect === undefined).map((t) => dayOf(t.txnDate)).sort();
  const completeFrom = firstCompleteDay({
    hasMovements: all.length > 0,
    createdOn: dayKeyOf(String(account.createdAt)),
    oldestImported: linked.length > 0 ? (imported[0] ?? null) : null,
    lastUnknownEffect: unknown.at(-1) ?? null,
  });
  const days = dailyBalances({ current: num(account.balanceCurrent), byDay, from, to, completeFrom });
  return {
    accountId: account.id,
    currency: account.currency,
    completeFrom: dateOf(completeFrom),
    days: days.map((day) => ({ ...day, date: dateOf(day.date) })),
  };
}

export const cardQueries: Record<string, RootResolver> = {
  async creditCardPeriods(args, ctx) {
    const reader = readerOf(ctx);
    const card = await cardOf(reader, ctx, String(args.accountId));
    if (!card) return { edges: [], pageInfo: { hasNextPage: false, hasPreviousPage: Boolean(args.after) } };
    const cycles = cyclesBefore(ctx.today, card.terms, num(args.first) || 1, (args.after as string | undefined) ?? undefined);
    const nodes = await figures(reader, ctx, card, cycles, ctx.today);
    return {
      edges: nodes.map((node) => ({ node, cursor: dayOf(node.statementDate) })),
      pageInfo: {
        hasNextPage: true,
        hasPreviousPage: Boolean(args.after),
        startCursor: nodes[0] ? dayOf(nodes[0].statementDate) : null,
        endCursor: nodes.length ? dayOf(nodes.at(-1)!.statementDate) : null,
      },
    };
  },

  async creditCardPeriod(args, ctx) {
    const reader = readerOf(ctx);
    const card = await cardOf(reader, ctx, String(args.accountId));
    if (!card) return null;
    const dates = args.statementDate
      ? cycleOf(statementOn(dayOf(args.statementDate), card.terms), card.terms)
      : payingCycle(ctx.today, card.terms);
    const [node] = await figures(reader, ctx, card, [dates], ctx.today);
    return node ?? null;
  },

  async creditUsage(args, ctx) {
    const reader = readerOf(ctx);
    const account = await reader.get('Account', String(args.accountId));
    if (!account || account.userId !== ctx.userId || account.type !== 'credit') return null;
    const usage = (await cardPlans(reader, ctx, account.id)).map(({ debt, purchase, reversal, occurrences }) => ({
      // Reversed by the bank (paso a meses): billed month by month. Without
      // its expense, the whole purchase is in the balance when the user
      // said so (cardBalanceFrom).
      charged:
        (Boolean(purchase && !purchase.cancelledAt && dayOf(purchase.txnDate) <= ctx.today) ||
          Boolean(!purchase && debt.cardBalanceFrom && dayOf(debt.cardBalanceFrom) <= ctx.today)) &&
        !(reversal && !reversal.cancelledAt && dayOf(reversal.txnDate) <= ctx.today),
      remaining: occurrences.filter((o) => dayOf(o.dueDate) > ctx.today).reduce((sum, o) => sum + num(o.expectedAmount), 0),
    }));
    return { ...creditUsage(-num(account.balanceCurrent), usage), plans: usage.filter((p) => p.remaining > 0).length };
  },

  async cardMonthSummary(args, ctx) {
    const reader = readerOf(ctx);
    const account = await requireAccount(reader, ctx, String(args.accountId));
    if (account.type !== 'credit') throw new LocalRuleError('The account is not a credit card');
    const year = num(args.year);
    const month = num(args.month);
    const monthStart = new Date(Date.UTC(year, month - 1, 1)).toISOString();
    const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString();
    const [statement] = (await reader.list('StatementImport', { userId: ctx.userId, accountId: account.id }))
      .filter((s) => s.status !== 'failed' && s.periodEnd && String(s.periodEnd) >= monthStart && String(s.periodEnd) <= monthEnd)
      .sort((a, b) => String(b.periodEnd).localeCompare(String(a.periodEnd)));
    const periodStart = String(statement?.periodStart ?? monthStart);
    const periodEnd = String(statement?.periodEnd ?? monthEnd);
    const payments: { recurringExpenseId: string; name: string; occurrenceId: string; dueDate: string; expectedAmount: number; status: string }[] = [];
    for (const expense of await reader.list('RecurringExpense', { userId: ctx.userId, accountId: account.id })) {
      for (const o of await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id })) {
        if (String(o.dueDate) < periodStart || String(o.dueDate) > periodEnd) continue;
        payments.push({ recurringExpenseId: expense.id, name: String(expense.name), occurrenceId: o.id, dueDate: String(o.dueDate), expectedAmount: num(o.expectedAmount), status: String(o.status) });
      }
    }
    payments.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
    return {
      accountId: account.id,
      year,
      month,
      // The statement's own figures; its lines (new charges) stay on the server.
      statement: statement
        ? {
            ...statement,
            statementBalance: optionalNum(statement.statementBalance),
            minimumPayment: optionalNum(statement.minimumPayment),
            noInterestPayment: optionalNum(statement.noInterestPayment),
            lines: [],
          }
        : null,
      periodStart,
      periodEnd,
      recurringPayments: payments,
      recurringExpected: sum(payments.map((p) => p.expectedAmount)),
      recurringPaid: sum(payments.filter((p) => p.status === 'paid').map((p) => p.expectedAmount)),
      newChargesCount: 0,
      newChargesAmount: 0,
    };
  },

  accountBalanceHistory: (args, ctx) => balanceHistory(readerOf(ctx), ctx, String(args.accountId), args.from, args.to),

  async accountsBalanceHistory(args, ctx) {
    const reader = readerOf(ctx);
    const accounts = (await reader.list('Account', { userId: ctx.userId }))
      .filter((a) => !a.archived && a.includeInTotal !== false)
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const currency = mainCurrency(accounts.map((a) => String(a.currency)), (args.currency as string | undefined) ?? null);
    const inCurrency = accounts.filter((a) => a.currency === currency);
    const histories = await Promise.all(
      inCurrency.map(async (a) => ({ isCredit: a.type === 'credit', history: await balanceHistory(reader, ctx, a.id, args.from, args.to) })),
    );
    const from0 = dayKeyOf(String(args.from));
    const to0 = dayKeyOf(String(args.to)) > ctx.today ? ctx.today : dayKeyOf(String(args.to));
    const dates = histories[0]
      ? histories[0].history.days.map((d) => dayOf(d.date))
      : Array.from({ length: Math.max(0, daysInRange(from0, to0)) }, (_, i) => addDayKeys(to0, -i));
    const days = combineBalances(
      histories.map(({ isCredit, history }) => ({ isCredit, days: history.days.map((d) => ({ ...d, date: dayOf(d.date) })) })),
      dates,
    );
    return { currency, accounts: inCurrency.length, days: days.map((d) => ({ ...d, date: dateOf(d.date) })) };
  },
};
