/**
 * Expense movements that could be a scheduled payment, answered on the
 * device like the API answers `loanExpenseCandidates` /
 * `recurringExpenseCandidates` (`expense-candidates.ts`): close in amount
 * and date, those naming it first; a search looks at any amount in the last
 * year. Movements that already pay something are left out.
 */
import {
  CANDIDATE_WINDOW_DAYS,
  FIXED_AMOUNT_TOLERANCE,
  rankExpenseCandidates,
  VARIABLE_AMOUNT_TOLERANCE,
} from '@finnit/rules/loan-links';
import { movementKey } from '@finnit/rules/payment-matching';

import { dayKeyOf } from '../../finance/dates';
import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { num } from './finance';
import { LocalRuleError, occurrenceById } from './recurring';
import { LocalNotFoundError } from './debts';

const DAY_MS = 86_400_000;
const MAX_CANDIDATES = 20;
const SEARCH_DAYS = 365;
const MAX_SEARCH = 40;

const textOf = (row: Row) => String(row.merchantName || row.description || '');
const localDay = (value: unknown) => new Date(`${dayKeyOf(String(value))}T00:00:00.000Z`);
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

async function candidates(
  reader: Reader,
  ctx: LocalContext,
  occurrenceId: string,
  search: string | null,
  kind: 'loan' | 'recurring',
) {
  const { occurrence, expense } = await occurrenceById(reader, ctx, occurrenceId);
  if (kind === 'loan' ? !expense.debtId : expense.debtId) {
    throw new LocalNotFoundError(kind === 'loan' ? 'Scheduled loan payment not found' : 'Recurring payment not found');
  }
  if (occurrence.transactionId) throw new LocalRuleError('This payment is already linked to a movement', 'CONFLICT');
  if (occurrence.status === 'skipped') throw new LocalRuleError('Reopen the payment before linking it');

  const debt = expense.debtId ? await reader.get('Debt', String(expense.debtId)) : null;
  const occurrences = await reader.list('RecurringOccurrence', {});
  const debtPayments = await reader.list('DebtPayment', {});
  const taken = new Set<string>([
    ...occurrences.flatMap((o) => (o.transactionId ? [String(o.transactionId)] : [])),
    ...debtPayments.flatMap((p) => (p.transactionId ? [String(p.transactionId)] : [])),
  ]);
  const movements = await reader.list('Transaction', { userId: ctx.userId, type: 'expense' });
  const byId = new Map(movements.map((m) => [m.id, m]));

  // What paid it before names it best.
  const knownKeys = new Set<string>();
  const before = expense.debtId
    ? debtPayments.filter((p) => p.debtId === expense.debtId && p.transactionId)
    : occurrences.filter((o) => o.recurringExpenseId === expense.id && o.transactionId);
  for (const row of before) {
    const paid = byId.get(String(row.transactionId));
    const key = paid ? movementKey(textOf(paid)) : '';
    if (key) knownKeys.add(key);
  }

  const dueDate = new Date(String(occurrence.dueDate));
  const expected = num(occurrence.expectedAmount);
  const tolerance = expense.isVariableAmount ? VARIABLE_AMOUNT_TOLERANCE : FIXED_AMOUNT_TOLERANCE;
  const text = search?.trim() ? fold(search.trim()) : null;
  const today = localDay(ctx.now.toISOString());
  const open = movements.filter((m) => {
    if (taken.has(m.id) || m.isPending || m.cancelledAt) return false;
    const day = localDay(m.txnDate);
    if (text) {
      if (day.getTime() < today.getTime() - SEARCH_DAYS * DAY_MS) return false;
      return [m.merchantName, m.description].some((t) => t && fold(String(t)).includes(text));
    }
    const amount = num(m.amount);
    return (
      Math.abs(day.getTime() - dueDate.getTime()) <= (CANDIDATE_WINDOW_DAYS + 1) * DAY_MS &&
      amount >= expected * (1 - tolerance) - 0.005 &&
      amount <= expected * (1 + tolerance) + 0.005
    );
  });

  const ranked = rankExpenseCandidates(
    open.map((m) => ({ id: m.id, date: localDay(m.txnDate), amount: num(m.amount), text: textOf(m) })),
    {
      dueDate,
      expected,
      variable: Boolean(expense.isVariableAmount),
      names: [expense.merchantPattern as string | null, debt?.lenderName as string | null, debt?.name as string | null, debt ? null : String(expense.name)],
      knownKeys,
      searching: Boolean(text),
    },
  );
  const accounts = new Map((await reader.list('Account', { userId: ctx.userId })).map((a) => [a.id, a]));
  return ranked.slice(0, text ? MAX_SEARCH : MAX_CANDIDATES).map((r) => {
    const m = byId.get(r.id)!;
    return {
      transactionId: m.id,
      date: m.txnDate,
      amount: num(m.amount),
      description: textOf(m),
      accountName: String(accounts.get(String(m.accountId))?.name ?? ''),
      nameMatch: r.nameMatch,
      exactAmount: r.exactAmount,
      score: r.score,
    };
  });
}

export const candidateQueries: Record<string, RootResolver> = {
  loanExpenseCandidates: (args, ctx) =>
    candidates(readerOf(ctx), ctx, String(args.occurrenceId), (args.search as string | null) ?? null, 'loan'),
  recurringExpenseCandidates: (args, ctx) =>
    candidates(readerOf(ctx), ctx, String(args.occurrenceId), (args.search as string | null) ?? null, 'recurring'),
};
