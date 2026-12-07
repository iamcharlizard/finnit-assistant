import { addMonthsTo } from '@finnit/rules/advisor-math';
import { countedInTotalsWhere } from '../../categories/category-scope';
import { isPrivateMovement } from '../guardrails';
import { dateOf, dayOf } from './common';
import type { ToolContext, ToolDeps } from './tool.types';

export interface CountedMovement {
  type: 'income' | 'expense';
  amount: number;
  /** `YYYY-MM-DD`. */
  day: string;
  month: string;
  categoryId: string | null;
  /** Private (and the PIN locked): its category is not shown. */
  hidden: boolean;
}

/**
 * Income and expenses that count (confirmed, not cancelled, in a category
 * that counts) in `currency`, from the 1st of `fromMonth` to the end of
 * `toMonth` (`YYYY-MM`).
 */
export async function countedMovements(
  deps: ToolDeps,
  ctx: ToolContext,
  currency: string,
  fromMonth: string,
  toMonth: string,
): Promise<CountedMovement[]> {
  const rows = await deps.prisma.transaction.findMany({
    where: {
      userId: ctx.userId,
      currency,
      isPending: false,
      cancelledAt: null,
      type: { in: ['income', 'expense'] },
      txnDate: {
        gte: dateOf(`${fromMonth}-01`),
        lt: dateOf(`${addMonthsTo(toMonth, 1)}-01`),
      },
      AND: [countedInTotalsWhere()],
    },
    select: {
      type: true,
      amount: true,
      txnDate: true,
      categoryId: true,
      isPrivate: true,
      alias: { select: { isPrivate: true, isProtected: true } },
    },
  });
  return rows.map((row) => {
    const d = dayOf(row.txnDate);
    return {
      type: row.type === 'income' ? 'income' : 'expense',
      amount: Number(row.amount),
      day: d,
      month: d.slice(0, 7),
      categoryId: row.categoryId,
      hidden: !ctx.privacyUnlocked && isPrivateMovement(row),
    };
  });
}

export const PERIODS = [
  'this_month',
  'last_month',
  'last_3_months',
  'last_6_months',
] as const;
export type Period = (typeof PERIODS)[number];

/** The months a period covers (`YYYY-MM`, oldest first). */
export function periodMonths(today: string, period: Period): string[] {
  const current = today.slice(0, 7);
  switch (period) {
    case 'this_month':
      return [current];
    case 'last_month':
      return [addMonthsTo(current, -1)];
    case 'last_3_months':
      return [-2, -1, 0].map((i) => addMonthsTo(current, i));
    case 'last_6_months':
      return [-5, -4, -3, -2, -1, 0].map((i) => addMonthsTo(current, i));
  }
}
