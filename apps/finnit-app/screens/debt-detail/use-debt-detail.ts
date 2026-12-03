import * as React from 'react';

import { buildChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import { buildLoanDetailView } from '@finnit/core/debts/detail-view';
import { cardTermsOf } from '@finnit/core/debts/card-installments';
import { DEBT_DETAIL_QUERY, type DebtDetailResult } from '@finnit/core/debts/request';
import type { Localizer } from '@finnit/core/i18n/translator';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useView } from '@/lib/graphql/use-view';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

function buildDebtDetail(data: DebtDetailResult, today: string, loc: Localizer) {
  return {
    ...buildLoanDetailView(data.debt, data.loanSchedule, { today, categories: data.categories }, loc),
    loanSchedule: data.loanSchedule,
    // A card purchase in installments: its installments are picked by cut-off.
    cardTerms: cardTermsOf(data.accounts.edges.find((e) => e.node.id === data.debt.linkedAccountId)?.node),
    accounts: data.accounts.edges.map((e) => e.node),
    categories: data.categories,
  };
}

export type DebtDetailView = ReturnType<typeof buildDebtDetail>;
export type ChargeScheduleView = ReturnType<typeof buildChargeScheduleView>;

/**
 * One debt's data (it reloads when movements change) and the payments of
 * each purchase paid in installments, by purchase id.
 */
export function useDebtDetail(id: string, today: string) {
  const l = useLocalizer();
  const result = useView({
    query: DEBT_DETAIL_QUERY,
    variables: { id, debtId: id },
    build: (data: DebtDetailResult, loc) => buildDebtDetail(data, today, loc),
  });
  useOnTransactionsChanged(result.refresh);

  const { view } = result;
  const debt = view?.debt;
  const chargeViews = React.useMemo(
    () =>
      view && debt
        ? new Map<string, ChargeScheduleView>(
            debt.charges
              .filter((c) => c.installments)
              .map((c) => [c.id, buildChargeScheduleView(debt, c, view.loanSchedule, { today }, l)] as const),
          )
        : new Map<string, ChargeScheduleView>(),
    [view, debt, today, l],
  );

  return { ...result, chargeViews };
}
