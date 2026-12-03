'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';

import {
  previewAllocation,
  type PaymentSurplus,
  type PendingPayment,
} from '@finnit/core/debts/allocation';
import {
  newPaymentForm,
  paymentMode,
  paymentSources,
  type PaymentForm,
  type PaymentFormErrors,
} from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import {
  dueOfChosen,
  initialChosen,
  paymentPrefillDebt,
} from '@finnit/core/debts/payment-prefill';
import type { ApiDebt } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { parseAmount } from '@finnit/core/new-entry/form';

/**
 * A new payment's form: how the money moves (transfer to a linked card or
 * an expense) and from which accounts, the amount (following the pending
 * payments it covers until the user types one), the date, account and
 * category, and how it splits over pending payments.
 */
export function usePaymentForm({
  debt,
  installment,
  pending,
  accounts,
  today,
}: {
  debt: ApiDebt;
  installment?: { occurrenceId: string; amount: number };
  pending?: PendingPayment[];
  accounts: ApiAccount[];
  today: DayKey;
}) {
  const locale = useLocale();
  const mode = React.useMemo(
    () => paymentMode(debt, accounts),
    [debt, accounts],
  );
  const sources = React.useMemo(
    () => paymentSources(mode, accounts),
    [mode, accounts],
  );
  // The pending payments it covers: the one it was opened from, else the
  // oldest; the amount follows them until the user types one.
  const [chosen, setChosen] = React.useState<string[]>(() =>
    initialChosen(pending, installment),
  );
  const [surplus, setSurplus] = React.useState<PaymentSurplus>('next');
  const [amountTyped, setAmountTyped] = React.useState(false);
  const [form, setForm] = React.useState<PaymentForm>(() =>
    newPaymentForm(paymentPrefillDebt(debt, { pending, chosen, installment }), {
      today,
      accountId: sources.length === 1 ? sources[0]!.id : '',
    }),
  );
  const [errors, setErrors] = React.useState<PaymentFormErrors>({});
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const allocating = Boolean(pending) && mode.kind === 'expense';
  const amount = parseAmount(form.amount);
  const preview =
    allocating && amount !== null
      ? previewAllocation(amount, pending!, chosen, surplus)
      : null;

  function update(patch: Partial<PaymentForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => clearFieldErrors(current, patch));
  }

  function choose(ids: string[]) {
    setChosen(ids);
    if (!amountTyped && ids.length > 0) {
      update({ amount: String(dueOfChosen(pending, ids)) });
    }
  }

  function typeAmount(value: string) {
    setAmountTyped(true);
    update({ amount: value });
  }

  return {
    mode,
    sources,
    form,
    errors,
    setErrors,
    update,
    typeAmount,
    allocating,
    chosen,
    choose,
    surplus,
    setSurplus,
    preview,
    money,
  };
}

export type PaymentFormState = ReturnType<typeof usePaymentForm>;
