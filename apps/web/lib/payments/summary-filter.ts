import type { RecurringKind } from '@finnit/core/finance/types';
import type { RecurringData } from '@finnit/core/recurring/view';

/** "Sin cuenta" in the summary's account filter. */
export const SUMMARY_NO_ACCOUNT = 'none';

export interface SummaryFilters {
  /** An account id, SUMMARY_NO_ACCOUNT, or null for every one. */
  account: string | null;
  kind: RecurringKind | null;
}

/**
 * The summary's data narrowed to one account and/or one type: its payments
 * and expenses, and for an account only that account (a card's estimate
 * stays only when the card is the one chosen).
 */
export function filterSummaryData<
  T extends Omit<RecurringData, 'syncedAccountIds'>,
>(data: T, { account, kind }: SummaryFilters): T {
  if (!account && !kind) return data;
  const fits = (e: { accountId: string | null; kind: RecurringKind }) =>
    (!kind || e.kind === kind) &&
    (!account || (e.accountId ?? SUMMARY_NO_ACCOUNT) === account);
  return {
    ...data,
    payments: data.payments.filter((p) => fits(p.recurringExpense)),
    expenses: data.expenses.filter(fits),
    // Card estimates are no recurring type; an account keeps only its own.
    accounts: kind
      ? data.accounts.filter(() => false)
      : account
        ? data.accounts.filter((a) => a.id === account)
        : data.accounts,
  };
}

/** The accounts and types the summary's payments have. */
export function summaryChoices(
  data: Omit<RecurringData, 'syncedAccountIds'>,
  noAccountLabel: string,
): { accounts: { value: string; label: string }[]; kinds: RecurringKind[] } {
  const names = new Map(data.accounts.map((a) => [a.id, a.name]));
  const accounts = new Map<string, string>();
  const kinds = new Set<RecurringKind>();
  for (const e of data.expenses) {
    kinds.add(e.kind);
    const id = e.accountId ?? SUMMARY_NO_ACCOUNT;
    accounts.set(
      id,
      e.accountId ? (names.get(e.accountId) ?? e.accountId) : noAccountLabel,
    );
  }
  return {
    accounts: [...accounts].map(([value, label]) => ({ value, label })),
    kinds: [...kinds],
  };
}
