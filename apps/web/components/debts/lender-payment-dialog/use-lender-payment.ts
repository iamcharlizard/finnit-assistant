'use client';

import * as React from 'react';

import {
  debtErrorMessage,
  lenderPaymentErrorMessage,
  loadLenderPaymentItems,
  recordLenderPayment,
} from '@finnit/core/debts/api';
import {
  hasErrors,
  paymentSources,
  validatePaymentForm,
  type PaymentForm,
  type PaymentFormErrors,
} from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import {
  lenderPaymentInput,
  lenderPaymentView,
  pickReceiver,
  preselectedItems,
  previewLenderPayment,
  type ApiLenderPaymentItems,
  type LenderPaymentView,
  type LenderTarget,
} from '@finnit/core/debts/lender-payment';
import { amountText } from '@finnit/core/finance/calculator';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { parseAmount } from '@finnit/core/new-entry/form';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** The scheduled payment the dialog was opened from (its items start ticked). */
export interface LenderPreselect {
  debtId: string;
  dueDate: string;
  occurrenceId?: string | null;
}

const dueOf = (view: LenderPaymentView, ids: ReadonlyArray<string>) =>
  view.items
    .filter((item) => ids.includes(item.id))
    .reduce((sum, item) => sum + item.due, 0);

/**
 * "Pagar a Oscar": loads everything owed to the lender, keeps the ticked
 * items, the receiver of what is left over and the movement's fields, and
 * previews the split with core's rules (`previewLenderPayment`). The
 * amount follows the ticked items until the user types one.
 */
export function useLenderPayment({
  target,
  preselect,
  accounts,
  today,
}: {
  target: LenderTarget;
  preselect?: LenderPreselect;
  accounts: ApiAccount[];
  today: DayKey;
}) {
  const l = useLocalizer();
  // Fixed for the dialog's life: what it was opened for.
  const [opened] = React.useState(() => ({ target, preselect }));
  const [data, setData] = React.useState<ApiLenderPaymentItems | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const sources = React.useMemo(
    () => paymentSources({ kind: 'expense' }, accounts),
    [accounts],
  );
  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [amountTyped, setAmountTyped] = React.useState(false);
  const [form, setForm] = React.useState<PaymentForm>(() => ({
    amount: '',
    date: today,
    accountId: sources.length === 1 ? sources[0]!.id : '',
    categoryId: '',
  }));
  const [errors, setErrors] = React.useState<PaymentFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    loadLenderPaymentItems(opened.target, gql)
      .then((items) => {
        if (!live) return;
        const loaded = lenderPaymentView(items, l);
        const ids = opened.preselect
          ? preselectedItems(loaded, opened.preselect)
          : [];
        setData(items);
        setPicked(ids);
        if (ids.length > 0)
          setForm((f) => ({ ...f, amount: amountText(dueOf(loaded, ids)) }));
      })
      .catch((error) => live && setLoadError(debtErrorMessage(error, l.t)));
    return () => {
      live = false;
    };
  }, [opened, l]);

  const view = React.useMemo(
    () => (data ? lenderPaymentView(data, l) : null),
    [data, l],
  );
  const amount = parseAmount(form.amount);
  const previewOf = (ids: string[], receiver: string | null) =>
    view
      ? previewLenderPayment(
          view,
          { amount, picked: ids, receiverId: receiver },
          l,
        )
      : null;
  const preview = previewOf(picked, receiverId);

  function update(patch: Partial<PaymentForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => clearFieldErrors(current, patch));
    setSubmitError(null);
  }

  function toggle(id: string, on: boolean) {
    const next = on ? [...picked, id] : picked.filter((other) => other !== id);
    setPicked(next);
    if (receiverId && next.includes(receiverId)) setReceiverId(null);
    if (!amountTyped && view && next.length > 0)
      update({ amount: amountText(dueOf(view, next)) });
  }

  /**
   * The payment that receives what is left over. When it can't take it
   * all it is ticked (`pickReceiver`) and the dialog asks for another.
   */
  function chooseReceiver(id: string) {
    // The previous receiver was already full: it stays, ticked.
    let ids = picked;
    if (receiverId && preview?.error === 'receiverOverflow')
      ids = pickReceiver(ids, receiverId).picked;
    if (previewOf(ids, id)?.error === 'receiverOverflow') {
      setPicked(pickReceiver(ids, id).picked);
      setReceiverId(null);
    } else {
      setPicked(ids);
      setReceiverId(id);
    }
  }

  function typeAmount(value: string) {
    setAmountTyped(true);
    update({ amount: value });
  }

  async function save(onSaved: () => void) {
    if (!view || !preview) return;
    const found = validatePaymentForm(form, {
      remaining: view.totalDue,
      today,
    });
    setErrors(found);
    if (hasErrors(found) || !preview.canSave || amount === null) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await recordLenderPayment(
        lenderPaymentInput(opened.target, {
          accountId: form.accountId,
          amount,
          date: form.date as DayKey,
          categoryId: form.categoryId || null,
          picked,
          receiverId,
        }),
        gql,
      );
      onSaved();
    } catch (error) {
      setSubmitError(lenderPaymentErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  return {
    view,
    loadError,
    sources,
    form,
    errors,
    update,
    typeAmount,
    picked,
    toggle,
    receiverId,
    chooseReceiver,
    preview,
    saving,
    submitError,
    save,
  };
}

export type LenderPaymentState = ReturnType<typeof useLenderPayment>;
