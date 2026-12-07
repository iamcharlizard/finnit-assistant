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
  validatePaymentForm,
  type PaymentForm,
  type PaymentFormErrors,
} from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import {
  existingMovementPayment,
  lenderPaymentInput,
  lenderPaymentView,
  pickReceiver,
  preselectedItems,
  previewLenderPayment,
  type ApiLenderPaymentItems,
  type LenderPaymentMovement,
  type LenderPaymentView,
  type LenderTarget,
} from '@finnit/core/debts/lender-payment';
import { amountText } from '@finnit/core/finance/calculator';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY } from '@finnit/core/finance/money';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { parseAmount } from '@finnit/core/new-entry/form';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** The scheduled payment the dialog was opened from (its items start ticked). */
export interface LenderPreselect {
  debtId: string;
  dueDate: string;
  occurrenceId?: string | null;
}

/**
 * The expense's data the dialog opens with ("Es el pago de…" with another
 * amount): the amount stays as typed, the payment's items ticked.
 */
export interface LenderFormPrefill {
  amount: number;
  accountId: string;
  date: DayKey;
  categoryId: string | null;
  picked: string[];
}

const dueOf = (view: LenderPaymentView, ids: ReadonlyArray<string>) =>
  view.items
    .filter((item) => ids.includes(item.id))
    .reduce((sum, item) => sum + item.due, 0);

/**
 * "Pagar a Oscar": loads everything owed to the lender, keeps the ticked
 * items, the receiver of what is left over and the movement's fields, and
 * previews the split with core's rules (`previewLenderPayment`). The
 * amount follows the ticked items until the user types one. With
 * `movement` ("Ligar gasto") that expense is the payment: its amount,
 * account and date are fixed.
 */
export function useLenderPayment({
  target,
  preselect,
  prefill,
  movement,
  accounts,
  today,
}: {
  target: LenderTarget;
  preselect?: LenderPreselect;
  prefill?: LenderFormPrefill;
  movement?: LenderPaymentMovement;
  accounts: ReadonlyArray<EntryAccount>;
  today: DayKey;
}) {
  const l = useLocalizer();
  // Fixed for the dialog's life: what it was opened for.
  const [opened] = React.useState(() => ({
    target,
    preselect,
    prefill,
    movement,
  }));
  const existing = React.useMemo(
    () =>
      opened.movement ? existingMovementPayment(opened.movement, l) : null,
    [opened, l],
  );
  const [data, setData] = React.useState<ApiLenderPaymentItems | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  // Expenses in pesos, from open accounts (`paymentSources` for an expense).
  const sources = React.useMemo(
    () =>
      accounts.filter((a) => !a.archived && a.currency === DEFAULT_CURRENCY),
    [accounts],
  );
  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [receiverAsk, setReceiverAsk] = React.useState(0);
  // A prefilled or fixed amount is the user's: ticking doesn't change it.
  const [amountTyped, setAmountTyped] = React.useState(
    Boolean(prefill || movement),
  );
  const [form, setForm] = React.useState<PaymentForm>(() => ({
    amount: existing
      ? amountText(existing.amount)
      : prefill
        ? amountText(prefill.amount)
        : '',
    date: existing?.date ?? prefill?.date ?? today,
    accountId:
      existing?.accountId ??
      prefill?.accountId ??
      (sources.length === 1 ? sources[0]!.id : ''),
    categoryId: prefill?.categoryId ?? '',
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
        const open = new Set(loaded.items.map((item) => item.id));
        const ids = opened.prefill
          ? opened.prefill.picked.filter((id) => open.has(id))
          : opened.preselect
            ? preselectedItems(loaded, opened.preselect)
            : [];
        setData(items);
        setPicked(ids);
        if (ids.length > 0 && !opened.prefill && !existing)
          setForm((f) => ({ ...f, amount: amountText(dueOf(loaded, ids)) }));
      })
      .catch((error) => live && setLoadError(debtErrorMessage(error, l.t)));
    return () => {
      live = false;
    };
  }, [opened, existing, l]);

  const view = React.useMemo(
    () => (data ? lenderPaymentView(data, l) : null),
    [data, l],
  );
  const amount = existing ? existing.amount : parseAmount(form.amount);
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
    setSubmitError(null);
  }

  function typeAmount(value: string) {
    if (existing) return;
    setAmountTyped(true);
    update({ amount: value });
  }

  async function save(onSaved: () => void) {
    if (!view || !preview) return;
    if (!existing) {
      const found = validatePaymentForm(form, {
        remaining: view.totalDue,
        today,
      });
      setErrors(found);
      if (hasErrors(found) || amount === null) return;
    }
    // Money is left over and nobody receives it: point at the picker.
    if (preview.needsReceiver) {
      setReceiverAsk((n) => n + 1);
      return;
    }
    if (!preview.canSave) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await recordLenderPayment(
        existing
          ? lenderPaymentInput(opened.target, {
              transactionId: existing.transactionId,
              picked,
              receiverId,
            })
          : lenderPaymentInput(opened.target, {
              accountId: form.accountId,
              amount: amount!,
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
    existing,
    sources,
    form,
    errors,
    update,
    typeAmount,
    picked,
    toggle,
    receiverId,
    chooseReceiver,
    receiverAsk,
    preview,
    saving,
    submitError,
    save,
  };
}

export type LenderPaymentState = ReturnType<typeof useLenderPayment>;
