import * as React from 'react';

import type { BudgetCategory } from '@finnit/core/budgets/types';
import { loadLenderPaymentItems, lenderPaymentErrorMessage } from '@finnit/core/debts/api';
import { paymentSources } from '@finnit/core/debts/form';
import {
  lenderPaymentView,
  type ApiLenderPaymentItems,
  type LenderPaymentMovement,
  type LenderTarget,
} from '@finnit/core/debts/lender-payment';
import { NEW_DEBT_FORM_QUERY, type NewDebtFormResult } from '@finnit/core/debts/request';
import type { ApiAccount } from '@finnit/core/finance/types';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** The expense "Ligar gasto" uses as the payment (works offline: the device answers `transaction`). */
const LENDER_MOVEMENT_QUERY = `query LenderMovement($id: String!) { transaction(id: $id) { id amount currency accountId txnDate } }`;

interface Loaded {
  items: ApiLenderPaymentItems;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  movement: LenderPaymentMovement | null;
}

const EXPENSE = { kind: 'expense' } as const;

/**
 * What "Pagar a Oscar" needs: the lender's open items, the accounts and
 * categories, and (with `movementId`) the expense that is the payment.
 */
export function useLenderData(target: LenderTarget, movementId: string | undefined) {
  const l = useLocalizer();
  const gql = useGql();
  const [data, setData] = React.useState<Loaded | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const targetKey = 'contactId' in target ? `c:${target.contactId}` : `d:${target.debtId}`;

  React.useEffect(() => {
    let live = true;
    Promise.all([
      loadLenderPaymentItems(target, gql),
      gql<NewDebtFormResult>(NEW_DEBT_FORM_QUERY),
      movementId
        ? gql<{ transaction: LenderPaymentMovement }>(LENDER_MOVEMENT_QUERY, { id: movementId }).then((r) => r.transaction)
        : Promise.resolve(null),
    ])
      .then(([items, rest, movement]) => {
        if (live) setData({ items, accounts: rest.accounts.edges.map((e) => e.node), categories: rest.categories, movement });
      })
      .catch((error: unknown) => {
        if (live) setLoadError(lenderPaymentErrorMessage(error, l.t));
      });
    return () => {
      live = false;
    };
    // The target's ids are what matters, not the object passed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, movementId, gql]);

  const view = React.useMemo(() => (data ? lenderPaymentView(data.items, l) : null), [data, l]);
  const sources = React.useMemo(() => (data ? paymentSources(EXPENSE, data.accounts) : []), [data]);
  return { data, view, sources, loadError };
}
