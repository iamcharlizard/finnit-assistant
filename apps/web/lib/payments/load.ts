import 'server-only';

import { serverGraphql } from '@/lib/api/server-graphql';
import { getLocalizer } from '@/lib/i18n/server';
import { summaryVariables } from '@finnit/core/calendar/summary';
import { todayKey } from '@finnit/core/finance/dates';
import type { RecurringView } from '@finnit/core/recurring/range';
import {
  RECURRING_QUERY,
  recurringData,
  recurringVariables,
  type RecurringResult,
} from '@finnit/core/recurring/request';
import {
  buildRecurringView,
  type ExpenseItem,
  type RecurringData,
  type RecurringScreenView,
} from '@finnit/core/recurring/view';

export interface PaymentsPageData {
  /** The visible period's payments and calendar (loans and card installments included). */
  calendar: RecurringScreenView;
  /** Every recurring expense, active and paused (card purchases in installments live in the card). */
  expenses: ExpenseItem[];
  /**
   * This month and the next ones, as data: the summary is built in the
   * browser so its filters (account, type) apply without a reload.
   */
  summaryData: Omit<RecurringData, 'syncedAccountIds'>;
}

/**
 * "Pagos" in one round: the calendar's period, the recurring expenses and
 * the summary's months, in parallel. Suggestions load in the browser (the
 * first detection may call AI).
 */
export async function loadPayments({
  view,
  date,
}: {
  view: RecurringView;
  date: string;
}): Promise<PaymentsPageData> {
  const today = todayKey();
  const [period, list, months, l] = await Promise.all([
    serverGraphql<RecurringResult>(
      RECURRING_QUERY,
      recurringVariables(view, date),
    ),
    serverGraphql<RecurringResult>(
      RECURRING_QUERY,
      recurringVariables('month', today, { excludeCardInstallments: true }),
    ),
    serverGraphql<RecurringResult>(RECURRING_QUERY, summaryVariables(today)),
    getLocalizer(),
  ]);
  const listView = buildRecurringView(
    recurringData(list),
    { view: 'month', date: today, today },
    l,
  );
  // The Set doesn't cross to the browser; the summary doesn't need it.
  const { syncedAccountIds: _synced, ...summaryData } = recurringData(months);
  void _synced;
  return {
    calendar: buildRecurringView(
      recurringData(period),
      { view, date, today },
      l,
    ),
    expenses: listView.expenses,
    summaryData,
  };
}
