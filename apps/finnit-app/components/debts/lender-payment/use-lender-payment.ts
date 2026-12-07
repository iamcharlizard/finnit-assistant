import * as React from 'react';

import type { BudgetCategory } from '@finnit/core/budgets/types';
import { loadLenderPaymentItems, lenderPaymentErrorMessage, recordLenderPayment } from '@finnit/core/debts/api';
import { hasErrors, paymentSources, validatePaymentForm, type PaymentForm, type PaymentFormErrors } from '@finnit/core/debts/form';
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
import { NEW_DEBT_FORM_QUERY, type NewDebtFormResult } from '@finnit/core/debts/request';
import type { DayKey } from '@finnit/core/finance/dates';
import { roundCents } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { parseAmount } from '@finnit/core/new-entry/form';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

/** The scheduled payment the sheet was opened from (its items come ticked). */
export interface LenderPaymentOrigin {
  debtId: string;
  dueDate: string;
  occurrenceId?: string | null;
  /** The account that usually pays it, preselected when it can pay. */
  accountId?: string | null;
}

interface Loaded {
  items: ApiLenderPaymentItems;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
}

const EXPENSE = { kind: 'expense' } as const;

const dueOf = (view: LenderPaymentView, ids: readonly string[]) =>
  roundCents(view.items.filter((item) => ids.includes(item.id)).reduce((sum, item) => sum + item.due, 0));

/**
 * "Pagar a Oscar": loads what is owed to the lender (and the accounts and
 * categories), keeps the ticked items, the receiver of what is left and
 * the amount/date/account/category, previews the split with core's rules
 * and records it (`recordLenderPayment`, offline too).
 */
export function useLenderPayment({
  target,
  from,
  today,
  onSaved,
}: {
  target: LenderTarget;
  from?: LenderPaymentOrigin;
  today: DayKey;
  onSaved: () => void;
}) {
  const l = useLocalizer();
  const gql = useGql();
  const [data, setData] = React.useState<Loaded | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const targetKey = 'contactId' in target ? `c:${target.contactId}` : `d:${target.debtId}`;

  React.useEffect(() => {
    let live = true;
    Promise.all([loadLenderPaymentItems(target, gql), gql<NewDebtFormResult>(NEW_DEBT_FORM_QUERY)])
      .then(([items, rest]) => {
        if (live) setData({ items, accounts: rest.accounts.edges.map((e) => e.node), categories: rest.categories });
      })
      .catch((error: unknown) => {
        if (live) setLoadError(lenderPaymentErrorMessage(error, l.t));
      });
    return () => {
      live = false;
    };
    // The target's ids are what matters, not the object passed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, gql]);

  const view = React.useMemo(() => (data ? lenderPaymentView(data.items, l) : null), [data, l]);
  const sources = React.useMemo(() => (data ? paymentSources(EXPENSE, data.accounts) : []), [data]);

  const [picked, setPicked] = React.useState<string[]>([]);
  const [receiverId, setReceiverId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<PaymentForm>({ amount: '', date: today, accountId: '', categoryId: '' });
  const [amountTyped, setAmountTyped] = React.useState(false);
  const [errors, setErrors] = React.useState<PaymentFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  // Set while rendering once the items arrive: the payment's own ones
  // ticked, their amount, and the usual (or only) account.
  const [ready, setReady] = React.useState(false);
  if (view && !ready) {
    setReady(true);
    const ids = from ? preselectedItems(view, from) : [];
    const due = dueOf(view, ids);
    const usual = from?.accountId && sources.some((a) => a.id === from.accountId) ? from.accountId : null;
    setPicked(ids);
    setForm((current) => ({
      ...current,
      amount: due > 0 ? String(due) : '',
      accountId: usual ?? (sources.length === 1 ? sources[0]!.id : ''),
    }));
  }

  const amount = parseAmount(form.amount);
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
    setSubmitError(null);
  }

  async function save() {
    if (!view || !preview) return;
    const found = validatePaymentForm(form, { remaining: view.totalDue, today });
    setErrors(found);
    if (hasErrors(found) || amount === null) return;
    if (!preview.canSave) {
      setSubmitError(
        preview.error && preview.error !== 'amountRequired' ? l.t(`debts.lenderPayment.errors.${preview.error}`) : null,
      );
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await recordLenderPayment(
        lenderPaymentInput(target, {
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
    picked,
    receiverId,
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
