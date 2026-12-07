import { Prisma, TransactionType } from '@finnit/database';

import { addDays, toLocalDateOnly } from '../../common/utils/local-date.util';
import { PrismaService } from '../../services/prisma.service';
import {
  CANDIDATE_WINDOW_DAYS,
  FIXED_AMOUNT_TOLERANCE,
  rankExpenseCandidates,
  VARIABLE_AMOUNT_TOLERANCE,
} from '../debts/loan-links';
import { movementKey } from '../debts/payment-matching';
import { toDateOnly } from './schedule.util';

const MAX_CANDIDATES = 20;
/** How far back a text search looks. */
const SEARCH_DAYS = 365;
const MAX_SEARCH = 40;

export const movementText = (t: {
  merchantName: string | null;
  description: string | null;
}) => t.merchantName || t.description || '';

export interface ExpenseCandidate {
  transactionId: string;
  date: Date;
  amount: number;
  description: string;
  accountName: string;
  nameMatch: boolean;
  exactAmount: boolean;
  score: number;
}

export interface CandidateTarget {
  dueDate: Date;
  expected: number;
  variable: boolean;
  /** Names the movement's text may carry (pattern, expense, lender). */
  names: (string | null | undefined)[];
  /** Texts of the movements that paid it before. */
  knownKeys: ReadonlySet<string>;
}

/**
 * Expense movements that could be a scheduled payment (a loan's or a
 * recurring expense's) and pay nothing yet: close in amount and date, those
 * naming it first. A search looks at any amount in the last year instead.
 */
export async function findExpenseCandidates(
  prisma: PrismaService,
  userId: string,
  target: CandidateTarget,
  search?: string,
): Promise<ExpenseCandidate[]> {
  const tolerance = target.variable
    ? VARIABLE_AMOUNT_TOLERANCE
    : FIXED_AMOUNT_TOLERANCE;
  const text = search?.trim();
  const where: Prisma.TransactionWhereInput = {
    userId,
    type: TransactionType.expense,
    isPending: false,
    cancelledAt: null,
    debtPayments: { none: {} },
    recurringPayment: { is: null },
    ...(text
      ? {
          txnDate: { gte: addDays(toDateOnly(new Date()), -SEARCH_DAYS) },
          OR: [
            { merchantName: { contains: text, mode: 'insensitive' } },
            { description: { contains: text, mode: 'insensitive' } },
          ],
        }
      : {
          txnDate: {
            gte: addDays(target.dueDate, -CANDIDATE_WINDOW_DAYS),
            lte: addDays(target.dueDate, CANDIDATE_WINDOW_DAYS + 1),
          },
          amount: {
            gte: cents(target.expected * (1 - tolerance)),
            lte: cents(target.expected * (1 + tolerance)),
          },
        }),
  };
  const movements = await prisma.transaction.findMany({
    where,
    include: { account: { select: { name: true } } },
    orderBy: { txnDate: 'desc' },
    take: text ? MAX_SEARCH * 2 : 200,
  });
  const byId = new Map(movements.map((m) => [m.id, m]));
  const ranked = rankExpenseCandidates(
    movements.map((m) => ({
      id: m.id,
      date: toLocalDateOnly(m.txnDate),
      amount: Number(m.amount),
      text: movementText(m),
    })),
    { ...target, searching: Boolean(text) },
  );
  return ranked.slice(0, text ? MAX_SEARCH : MAX_CANDIDATES).map((r) => {
    const m = byId.get(r.id)!;
    return {
      transactionId: m.id,
      date: m.txnDate,
      amount: Number(m.amount),
      description: movementText(m),
      accountName: m.account.name,
      nameMatch: r.nameMatch,
      exactAmount: r.exactAmount,
      score: r.score,
    };
  });
}

/** The texts of movements that paid something before (they name it best). */
export function knownKeysOf(
  texts: { merchantName: string | null; description: string | null }[],
): Set<string> {
  const keys = new Set<string>();
  for (const t of texts) {
    const key = movementKey(movementText(t));
    if (key) keys.add(key);
  }
  return keys;
}

const cents = (amount: number) => Math.round(amount * 100) / 100;
