'use client';

import * as React from 'react';

import { todayKey, type DayKey } from '@finnit/core/finance/dates';
import {
  PAYABLE_PAYMENTS_QUERY,
  payableOptions,
  payableVariables,
  type PayableOption,
  type PayablePaymentsResult,
} from '@finnit/core/recurring/pay';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** The payments an expense can pay ("Es el pago de…"); null while loading. */
export function usePayable(around: DayKey | undefined): PayableOption[] | null {
  const l = useLocalizer();
  const [payments, setPayments] = React.useState<
    PayablePaymentsResult['upcomingPayments'] | null
  >(null);
  React.useEffect(() => {
    let live = true;
    gql<PayablePaymentsResult>(
      PAYABLE_PAYMENTS_QUERY,
      payableVariables(todayKey(), around),
    )
      .then((data) => live && setPayments(data.upcomingPayments))
      // A convenience: without it the form just has no "Es el pago de…".
      .catch(() => live && setPayments([]));
    return () => {
      live = false;
    };
  }, [around]);
  return React.useMemo(
    () => (payments ? payableOptions(payments, todayKey(), l) : null),
    [payments, l],
  );
}
