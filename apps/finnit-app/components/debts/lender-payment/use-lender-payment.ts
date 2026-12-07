import * as React from 'react';

import { lenderPaymentErrorMessage, recordLenderPayment } from '@finnit/core/debts/api';
import { hasErrors, validatePaymentForm, type PaymentForm, type PaymentFormErrors } from '@finnit/core/debts/form';
import {
  existingMovementPayment,
  lenderPaymentInput,
  pickReceiver,
  preselectedItems,
  previewLenderPayment,
  type LenderDialogPrefill,
  type LenderPaymentView,
  type LenderTarget,
} from '@finnit/core/debts/lender-payment';
import type { DayKey } from '@finnit/core/finance/dates';
import { roundCents } from '@finnit/core/finance/money';
import { parseAmount } from '@finnit/core/new-entry/form';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { useLenderData } from './use-lender-data';

/** The scheduled payment the sheet was opened from (its items come ticked). */
export interface LenderPaymentOrigin {
  debtId: string;
  dueDate: string;
  occurrenceId?: string | null;
  /** The account that usually pays it, preselected when it can pay. */
  accountId?: string | null;
}

const dueOf = (view: LenderPaymentView, ids: readonly string[]) =>
  roundCents(view.items.filter((item) => ids.includes(item.id)).reduce((sum, item) => sum + item.due, 0));

/**
 * "Pagar a Oscar": loads what is owed to the lender (and the accounts and
 * categories), keeps the ticked items, the receiver of what is left and
 * the amount/date/account/category, previews the split with core's rules
 * and records it (`recordLenderPayment`, offline too). With `prefill` (an
 * expense the new-entry form didn't save) its data come filled in; with
 * `movementId` an expense already recorded is the payment: its amount,
 * account and date are fixed ("Ligar gasto").
 */
export function useLenderPayment({
  target,
  from,
  prefill,
  movementId,
  today,
  onSaved,
}: {
  target: LenderTarget;
  from?: LenderPaymentOrigin;
  prefill?: LenderDialogPrefill;
  movementId?: string;
  today: DayKey;
  onSaved: () => void;
}) {
  const l = useLocalizer();
  const gql = useGql();
  const { data, view, sources, loadError } = useLenderData(target, movementId);
  const existing = React.useMemo(() => (data?.movement ? existingMovementPayment(data.movement, l) : null), [data, l]);

  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<PaymentForm>({ amount: '', date: today, accountId: '', categoryId: '' });
  const [amountTyped, setAmountTyped] = React.useState(Boolean(prefill || movementId));
  const [errors, setErrors] = React.useState<PaymentFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  /** Saved with money left and no receiver: the picker asks for one. */
  const [receiverMissing, setReceiverMissing] = React.useState(0);

  // Set while rendering once the items arrive: the payment's own ones
  // ticked, their amount, and the usual (or only) account.
  const [ready, setReady] = React.useState(false);
  if (view && !ready) {
    setReady(true);
    const ids = prefill ? prefill.picked.filter((id) => view.items.some((item) => item.id === id)) : from ? preselectedItems(view, from) : [];
    const due = dueOf(view, ids);
    const usual = from?.accountId && sources.some((a) => a.id === from.accountId) ? from.accountId : null;
    setPicked(ids);
    setForm((current) =>
      existing
        ? { ...current, amount: String(existing.amount), date: existing.date, accountId: existing.accountId }
        : prefill
          ? { amount: String(prefill.amount), date: prefill.date, accountId: prefill.accountId, categoryId: prefill.categoryId ?? '' }
          : { ...current, amount: due > 0 ? String(due) : '', accountId: usual ?? (sources.length === 1 ? sources[0]!.id : '') },
    );
  }

  const amount = existing ? existing.amount : parseAmount(form.amount);
  const preview = view ? previewLenderPayment(view, { amount, picked, receiverId }, l) : null;

  function update(patch: Partial<PaymentForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof PaymentForm];
      return next;
    });
    setSubmitError(null);
  }

  function toggle(id: string, on: boolean) {
    if (!view) return;
    const ids = on ? [...picked, id] : picked.filter((other) => other !== id);
    setPicked(ids);
    if (id === receiverId || ids.length === 0) setReceiverId(null);
    if (!amountTyped && ids.length > 0) update({ amount: String(dueOf(view, ids)) });
    setSubmitError(null);
  }

  /** The receiver of what is left; when the last one couldn't take it all, it stays ticked. */
  function chooseReceiver(id: string) {
    if (preview?.error === 'receiverOverflow' && receiverId && receiverId !== id) {
      setPicked(pickReceiver(picked, receiverId).picked);
    }
    setReceiverId(id);
    setReceiverMissing(0);
    setSubmitError(null);
  }

  async function save() {
    if (!view || !preview || amount === null) return;
    if (!existing) {
      const found = validatePaymentForm(form, { remaining: view.totalDue, today });
      setErrors(found);
      if (hasErrors(found)) return;
    }
    if (!preview.canSave) {
      // Money left over: point at the picker instead of only saying so.
      if (preview.needsReceiver && !receiverId) {
        setReceiverMissing((n) => n + 1);
        setSubmitError(null);
        return;
      }
      setSubmitError(
        preview.error && preview.error !== 'amountRequired' ? l.t(`debts.lenderPayment.errors.${preview.error}`) : null,
      );
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await recordLenderPayment(
        existing
          ? lenderPaymentInput(target, { transactionId: existing.transactionId, picked, receiverId })
          : lenderPaymentInput(target, {
              accountId: form.accountId,
              amount,
              date: form.date as DayKey,
              categoryId: form.categoryId || null,
              picked,
              receiverId,
            }),
        gql,
      );
      // Balances, Pagos and the widget's payments all moved.
      emitTransactionsChanged();
      requestWidgetSync();
      onSaved();
    } catch (error) {
      setSubmitError(lenderPaymentErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  return {
    view,
    loadError,
    categories: data?.categories ?? [],
    sources,
    existing,
    picked,
    receiverId,
    receiverMissing,
    form,
    errors,
    preview,
    saving,
    submitError,
    update,
    toggle,
    chooseReceiver,
    onAmountTyped: () => setAmountTyped(true),
    save,
  };
}

export type LenderPaymentState = ReturnType<typeof useLenderPayment>;
