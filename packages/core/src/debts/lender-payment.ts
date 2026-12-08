/**
 * "Pagar a Oscar": one payment to a person for everything owed on their
 * personal loans (`lenderPaymentItems`). What the dialog (web) and the
 * sheet (app) show: the loans and their open items (date or "Sin fecha
 * límite", concept, what is left, a bar when paid in part, overdue), and
 * how an amount splits over the ticked items with the API's own rules
 * (`allocateToItems` from `@finnit/rules`): what it covers, the item left
 * paid in part, and the money left over that must go to a receiver.
 * Pure: the apps render what these return and send `lenderPaymentInput`.
 */
import {
  allocateToItems,
  type ItemsAllocationError,
} from '@finnit/rules/lender-payment';

import { dayKeyOf, shortDate, type DayKey } from '../finance/dates';
import { maskMoneyLabel, maskMoneyText, maskRowLabels } from '../finance/mask';
import { DEFAULT_CURRENCY, formatMoney } from '../finance/money';
import type { Localizer } from '../i18n/translator';

// ── API ─────────────────────────────────────────────────────────────────

export type LenderItemKind = 'installment' | 'occurrence';

export interface ApiLenderPaymentItem {
  /** Installment `<chargeId>#<n>`, or the scheduled payment's id. */
  id: string;
  kind: LenderItemKind;
  debtId: string;
  chargeId: string | null;
  description: string | null;
  /** 0 for scheduled payments. */
  number: number;
  of: number;
  /** Null: without a deadline. */
  dueDate: string | null;
  amount: number;
  paid: number;
  due: number;
  overdue: boolean;
}

export interface ApiLenderPaymentLoan {
  debtId: string;
  name: string;
  balance: number;
  /** Owed beyond its items (loans with an agreed payment): only an abono reaches it. */
  extra: number;
  items: ApiLenderPaymentItem[];
}

export interface ApiLenderPaymentItems {
  contactId: string | null;
  lenderName: string;
  totalDue: number;
  loans: ApiLenderPaymentLoan[];
}

export const LENDER_PAYMENT_ITEM_FIELDS =
  'id kind debtId chargeId description number of dueDate amount paid due overdue';

export const LENDER_PAYMENT_ITEMS_FIELDS = `contactId lenderName totalDue loans { debtId name balance extra items { ${LENDER_PAYMENT_ITEM_FIELDS} } }`;

/** Everything owed to a contact (`contactId`), or on one loan whose lender is only a name (`debtId`). */
export const LENDER_PAYMENT_ITEMS_QUERY = `query LenderPaymentItems($contactId: ID, $debtId: ID) { lenderPaymentItems(contactId: $contactId, debtId: $debtId) { ${LENDER_PAYMENT_ITEMS_FIELDS} } }`;

export const RECORD_LENDER_PAYMENT_MUTATION = `mutation RecordLenderPayment($input: RecordLenderPaymentInput!) { recordLenderPayment(input: $input) { transactionId debtIds } }`;

/** Who is paid: a contact (all their personal loans) or one loan. */
export type LenderTarget = { contactId: string } | { debtId: string };

/** The target of a loan: its contact when it has one, else the loan. */
export function lenderTargetOf(debt: {
  id: string;
  lenderContactId: string | null;
}): LenderTarget {
  return debt.lenderContactId
    ? { contactId: debt.lenderContactId }
    : { debtId: debt.id };
}

// ── View ────────────────────────────────────────────────────────────────

export interface LenderItemView {
  id: string;
  kind: LenderItemKind;
  debtId: string;
  /** 'YYYY-MM-DD'; null = without a deadline. */
  dueDate: DayKey | null;
  /** "15 dic" or "Sin fecha límite". */
  dateLabel: string;
  /** "Lavadora 02/06", "Renta", or the loan's name. */
  concept: string;
  amount: number;
  paid: number;
  due: number;
  /** "Falta $500.00". */
  dueLabel: string;
  /** "Pagado $300.00 de $1,000.00" when paid in part, else null. */
  paidLabel: string | null;
  /** Paid share, 0–1 (a bar when 0 < progress < 1). */
  progress: number;
  overdue: boolean;
}

export interface LenderLoanView {
  debtId: string;
  name: string;
  balance: number;
  balanceLabel: string;
  items: LenderItemView[];
}

export interface LenderPaymentView {
  lenderName: string;
  /** "Pagar a Oscar". */
  title: string;
  totalDue: number;
  /** "Te falta $3,600.00". */
  owedLabel: string;
  loans: LenderLoanView[];
  /** Every item, as listed (each loan's in date order, undated last). */
  items: LenderItemView[];
  /** Owed beyond the items, per loan (abonos only). */
  extras: { debtId: string; amount: number }[];
}

const twoDigits = (n: number) => String(n).padStart(2, '0');
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What an item is for, as lists name it: "Lavadora 02/06" (an installment
 * of several), "Renta", or the loan's name (a scheduled payment, or an
 * amount without a description).
 */
export function lenderItemConcept(
  item: {
    kind: LenderItemKind;
    description: string | null;
    number: number;
    of: number;
  },
  loanName: string,
): string {
  const counted =
    item.kind === 'installment' && item.of > 1
      ? `${twoDigits(item.number)}/${twoDigits(item.of)}`
      : null;
  return (
    [
      item.description ?? (item.kind === 'occurrence' ? loanName : null),
      counted,
    ]
      .filter(Boolean)
      .join(' ') || loanName
  );
}

export function lenderPaymentView(
  data: ApiLenderPaymentItems,
  { locale, t }: Localizer,
): LenderPaymentView {
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const loans = data.loans.map(
    (loan): LenderLoanView => ({
      debtId: loan.debtId,
      name: loan.name,
      balance: loan.balance,
      balanceLabel: money(loan.balance),
      items: loan.items.map((item): LenderItemView => {
        const dueDate = item.dueDate ? dayKeyOf(item.dueDate) : null;
        const concept = lenderItemConcept(item, loan.name);
        const partial = item.paid > 0 && item.due > 0;
        return {
          id: item.id,
          kind: item.kind,
          debtId: item.debtId,
          dueDate,
          dateLabel: dueDate
            ? shortDate(dueDate, locale)
            : t('debts.lenderPayment.noDeadline'),
          concept,
          amount: item.amount,
          paid: item.paid,
          due: item.due,
          dueLabel: t('debts.lenderPayment.due', { amount: money(item.due) }),
          paidLabel: partial
            ? t('debts.lenderPayment.paidOf', {
                paid: money(item.paid),
                amount: money(item.amount),
              })
            : null,
          progress: item.amount > 0 ? Math.min(1, item.paid / item.amount) : 0,
          overdue: item.overdue,
        };
      }),
    }),
  );
  return {
    lenderName: data.lenderName,
    title: t('debts.lenderPayment.title', { name: data.lenderName }),
    totalDue: data.totalDue,
    owedLabel: t('debts.lenderPayment.owed', { amount: money(data.totalDue) }),
    loans,
    items: loans.flatMap((loan) => loan.items),
    extras: data.loans
      .filter((loan) => loan.extra > 0)
      .map((loan) => ({ debtId: loan.debtId, amount: loan.extra })),
  };
}

/**
 * The items to tick when the dialog opens from a scheduled payment (Pagos,
 * the loan's schedule): that loan's open items due on that date.
 */
export function preselectedItems(
  view: LenderPaymentView,
  payment: { debtId: string; dueDate: string; occurrenceId?: string | null },
): string[] {
  const day = dayKeyOf(payment.dueDate);
  return view.items
    .filter(
      (item) =>
        item.debtId === payment.debtId &&
        ((item.kind === 'occurrence' && item.id === payment.occurrenceId) ||
          (item.kind === 'installment' && item.dueDate === day)),
    )
    .map((item) => item.id);
}

/** The API items of a scheduled payment (Pagos, "Es el pago de…"): as `preselectedItems`. */
export function itemsOfPayment(
  data: ApiLenderPaymentItems,
  payment: { debtId: string; dueDate: string; occurrenceId?: string | null },
): ApiLenderPaymentItem[] {
  const day = dayKeyOf(payment.dueDate);
  return data.loans
    .flatMap((loan) => loan.items)
    .filter(
      (item) =>
        item.debtId === payment.debtId &&
        ((item.kind === 'occurrence' && item.id === payment.occurrenceId) ||
          (item.kind === 'installment' &&
            item.dueDate !== null &&
            dayKeyOf(item.dueDate) === day)),
    );
}

/** What "Pagar a …" opens with when an expense can't simply pay one payment. */
export interface LenderDialogPrefill {
  target: LenderTarget;
  lenderName: string;
  amount: number;
  accountId: string;
  date: DayKey;
  categoryId: string | null;
  /** The payment's items, ticked. */
  picked: string[];
}

export type LenderExpensePlan =
  /** The amount is exactly what the payment owes: record it (RecordLenderPaymentInput). */
  | { kind: 'record'; input: Record<string, unknown> }
  /** Any other amount: the user splits it in "Pagar a …" (nothing is saved). */
  | { kind: 'needsLenderDialog'; prefill: LenderDialogPrefill };

/**
 * An expense paying a personal loan's scheduled payment ("Es el pago de…"):
 * the exact amount it owes is recorded on its items; any other amount opens
 * "Pagar a …" with the payment ticked and the expense's data.
 */
export function lenderPaymentForExpense(
  target: LenderTarget,
  data: ApiLenderPaymentItems,
  payment: { debtId: string; dueDate: string; occurrenceId?: string | null },
  expense: {
    amount: number;
    accountId: string;
    date: DayKey;
    categoryId?: string | null;
  },
): LenderExpensePlan {
  const items = itemsOfPayment(data, payment);
  const picked = items.map((item) => item.id);
  const due = cents(items.reduce((sum, item) => sum + item.due, 0));
  if (picked.length > 0 && Math.abs(cents(expense.amount) - due) < 0.005) {
    return {
      kind: 'record',
      input: lenderPaymentInput(target, {
        accountId: expense.accountId,
        amount: expense.amount,
        date: expense.date,
        categoryId: expense.categoryId,
        picked,
      }),
    };
  }
  return {
    kind: 'needsLenderDialog',
    prefill: {
      target,
      lenderName: data.lenderName,
      amount: expense.amount,
      accountId: expense.accountId,
      date: expense.date,
      categoryId: expense.categoryId ?? null,
      picked,
    },
  };
}

// ── Preview ─────────────────────────────────────────────────────────────

/** What an item ends up with after the payment. */
export interface LenderItemResult {
  /** What this payment gives it. */
  amount: number;
  paidAfter: number;
  /** 0–1. */
  progressAfter: number;
  settles: boolean;
}

export type LenderPaymentMode =
  /** Ticked items: they are paid in date order. */
  | 'items'
  /** Nothing ticked: an abono, oldest first. */
  | 'abono';

export interface LenderPaymentPreview {
  mode: LenderPaymentMode;
  /** What the ticked items still owe. */
  picked: number;
  /** "Cubre $1,200.00": what the payment puts on the ticked items. */
  covers: number;
  coversLabel: string;
  /** Due on the ticked items beyond the amount (the last stays paid in part). */
  shortfall: number;
  /** Beyond the ticked items. */
  surplus: number;
  /** Not placed anywhere: must be 0 to save. */
  leftover: number;
  /**
   * What the dialog says under the list (already translated): the abono
   * note, "Sobran $X. ¿A qué pago lo aplicamos?", "Aún sobran…", the
   * shortfall, "more than you owe", or null when it covers exactly.
   */
  note: string | null;
  /** Money is left: the user must pick the item that receives it (any not ticked). */
  needsReceiver: boolean;
  /** Items that can receive what is left (open and not ticked). */
  receiverIds: string[];
  /** The item left paid in part, if any. */
  partialId: string | null;
  /** Each item the payment reaches, with its resulting bar. */
  results: Record<string, LenderItemResult>;
  /** Null when it can be saved. */
  error: ItemsAllocationError | 'amountRequired' | null;
  canSave: boolean;
}

/**
 * How `amount` splits over the `picked` items (and the receiver of what is
 * left), exactly as the API will split it.
 */
export function previewLenderPayment(
  view: LenderPaymentView,
  {
    amount,
    picked,
    receiverId,
  }: {
    amount: number | null;
    picked: ReadonlyArray<string>;
    receiverId?: string | null;
  },
  { locale, t }: Localizer,
): LenderPaymentPreview {
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const value = amount !== null && amount > 0 ? amount : 0;
  const pickedSet = new Set(picked);
  const items = view.items.map((item) => ({
    id: item.id,
    debtId: item.debtId,
    due: item.due,
    dueDate: item.dueDate,
  }));
  const result = allocateToItems({
    amount: value,
    items,
    picked: [...pickedSet],
    receiverId: pickedSet.size > 0 ? (receiverId ?? null) : null,
    extras: view.extras,
  });
  const byId = new Map(view.items.map((item) => [item.id, item]));
  const results: Record<string, LenderItemResult> = {};
  for (const part of result.allocations) {
    const item = byId.get(part.id)!;
    const paidAfter = cents(item.paid + part.amount);
    results[part.id] = {
      amount: part.amount,
      paidAfter,
      progressAfter: item.amount > 0 ? Math.min(1, paidAfter / item.amount) : 0,
      settles: part.settles,
    };
  }
  const pickedDue = cents(
    view.items
      .filter((item) => pickedSet.has(item.id))
      .reduce((sum, item) => sum + item.due, 0),
  );
  const covers = cents(
    result.allocations
      .filter((a) => pickedSet.has(a.id))
      .reduce((sum, a) => sum + a.amount, 0),
  );
  const mode: LenderPaymentMode = pickedSet.size > 0 ? 'items' : 'abono';
  const needsReceiver =
    result.error === 'needsReceiver' ||
    result.error === 'receiverOverflow' ||
    result.error === 'invalidReceiver';
  const error = value <= 0 ? 'amountRequired' : result.error;

  let note: string | null = null;
  if (value > 0) {
    if (result.error === 'overBalance')
      note = t('debts.lenderPayment.overBalance', {
        amount: money(view.totalDue),
      });
    else if (mode === 'abono') note = t('debts.lenderPayment.abono');
    else if (
      result.error === 'needsReceiver' ||
      result.error === 'invalidReceiver'
    )
      note = t('debts.lenderPayment.surplus', {
        amount: money(result.surplus),
      });
    else if (result.error === 'receiverOverflow')
      note = t('debts.lenderPayment.stillLeft', {
        amount: money(result.leftover),
      });
    else if (result.shortfall > 0)
      note = t('debts.lenderPayment.shortfall', {
        amount: money(result.shortfall),
      });
    else if (result.surplus > 0)
      note = t('debts.lenderPayment.toReceiver', {
        amount: money(result.surplus),
      });
  }
  return {
    mode,
    picked: pickedDue,
    covers,
    coversLabel: t('debts.lenderPayment.covers', { amount: money(covers) }),
    shortfall: result.shortfall,
    surplus: result.surplus,
    leftover: result.leftover,
    note,
    needsReceiver,
    receiverIds: view.items
      .filter((item) => !pickedSet.has(item.id) && item.due > 0)
      .map((item) => item.id),
    partialId: result.partialId,
    results,
    error,
    canSave: error === null,
  };
}

/**
 * After the receiver can't take everything left (`receiverOverflow`), the
 * dialog ticks it and asks again: the new ticked list and no receiver.
 */
export function pickReceiver(
  picked: ReadonlyArray<string>,
  receiverId: string,
): { picked: string[]; receiverId: null } {
  return { picked: [...new Set([...picked, receiverId])], receiverId: null };
}

/** RecordLenderPaymentInput of a payment the preview can save. */
export function lenderPaymentInput(
  target: LenderTarget,
  payment:
    | {
        accountId: string;
        amount: number;
        date: DayKey;
        categoryId?: string | null;
        picked: ReadonlyArray<string>;
        receiverId?: string | null;
        transactionId?: null;
      }
    | {
        /** An expense already recorded is the payment (its amount, account and date). */
        transactionId: string;
        picked: ReadonlyArray<string>;
        receiverId?: string | null;
      },
): Record<string, unknown> {
  const items = {
    itemIds: [...new Set(payment.picked)],
    ...(payment.picked.length > 0 &&
      payment.receiverId && { receiverId: payment.receiverId }),
  };
  if (payment.transactionId) {
    return { ...target, transactionId: payment.transactionId, ...items };
  }
  const fresh = payment as Extract<typeof payment, { accountId: string }>;
  return {
    ...target,
    accountId: fresh.accountId,
    amount: fresh.amount,
    date: fresh.date,
    ...(fresh.categoryId && { categoryId: fresh.categoryId }),
    ...items,
  };
}

// ── An expense already recorded as the payment ──────────────────────────

/** The movement "Pagar a …" uses instead of making one ("Ligar gasto"). */
export interface LenderPaymentMovement {
  id: string;
  amount: number;
  currency?: string | null;
  accountId: string;
  /** 'YYYY-MM-DD' or an ISO instant. */
  txnDate: string;
}

/**
 * The dialog in "existing movement" mode: its amount is the movement's
 * (fixed: preview with it), and what it says about it.
 */
export function existingMovementPayment(
  movement: LenderPaymentMovement,
  { locale, t }: Localizer,
): {
  transactionId: string;
  /** Fixed: the preview runs with it and the field is read-only. */
  amount: number;
  accountId: string;
  date: DayKey;
  /** "Con el gasto de $400.00 del 5 dic". */
  label: string;
  /** "Se usa ese movimiento: …". */
  hint: string;
} {
  const date = dayKeyOf(movement.txnDate);
  return {
    transactionId: movement.id,
    amount: Math.abs(movement.amount),
    accountId: movement.accountId,
    date,
    label: t('debts.lenderPayment.existingMovement', {
      amount: formatMoney(
        Math.abs(movement.amount),
        movement.currency ?? DEFAULT_CURRENCY,
        locale,
      ),
      date: shortDate(date, locale),
    }),
    hint: t('debts.lenderPayment.existingMovementHint'),
  };
}

// ── Reopening: its money moves to another payment ──────────────────────

export interface ApiLenderReopenOptions {
  reopenedIds: string[];
  freed: number;
  receivers: ApiLenderPaymentItems;
}

export const LENDER_REOPEN_OPTIONS_QUERY = `query LenderReopenOptions($itemId: ID!) { lenderReopenOptions(itemId: $itemId) { reopenedIds freed receivers { ${LENDER_PAYMENT_ITEMS_FIELDS} } } }`;

export const REOPEN_LENDER_PAYMENT_MUTATION = `mutation ReopenLenderPayment($input: ReopenLenderPaymentInput!) { reopenLenderPayment(input: $input) { debtIds moved reopenedIds } }`;

export interface LenderReopenView {
  /** "Reabrir pago". */
  title: string;
  reopenedIds: string[];
  freed: number;
  /** "Los $300.00 de este pago pasan a otro pago de Oscar." or "…solo se reabre." */
  note: string;
  /** Nothing to move: reopen at once (no list). */
  nothingToMove: boolean;
  /** The person's other open items: the ones that can receive it. */
  receivers: LenderPaymentView;
}

export function lenderReopenView(
  data: ApiLenderReopenOptions,
  localizer: Localizer,
): LenderReopenView {
  const { locale, t } = localizer;
  const receivers = lenderPaymentView(data.receivers, localizer);
  const nothingToMove = !(data.freed > 0);
  return {
    title: t('debts.lenderReopen.title'),
    reopenedIds: data.reopenedIds,
    freed: data.freed,
    note: nothingToMove
      ? t('debts.lenderReopen.nothingFreed')
      : t('debts.lenderReopen.freed', {
          amount: formatMoney(data.freed, DEFAULT_CURRENCY, locale),
          name: data.receivers.lenderName,
        }),
    nothingToMove,
    receivers,
  };
}

export interface LenderReopenPreview {
  /** What each item receives, with its resulting bar. */
  results: Record<string, LenderItemResult>;
  /** What the dialog says under the list (translated), or null. */
  note: string | null;
  /** Money is still left: the user picks one more item (`pickReceiver`). */
  needsReceiver: boolean;
  leftover: number;
  error: ItemsAllocationError | 'nothingToReceive' | null;
  canSave: boolean;
}

/**
 * Where the freed money goes, exactly as `reopenLenderPayment` will put
 * it: the ticked items then the receiver, only the receiver, or (neither)
 * oldest first.
 */
export function previewLenderReopen(
  view: LenderReopenView,
  {
    picked,
    receiverId,
  }: { picked: ReadonlyArray<string>; receiverId?: string | null },
  localizer: Localizer,
): LenderReopenPreview {
  const { locale, t } = localizer;
  if (view.nothingToMove) {
    return {
      results: {},
      note: null,
      needsReceiver: false,
      leftover: 0,
      error: null,
      canSave: true,
    };
  }
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const onlyReceiver = picked.length === 0 && Boolean(receiverId);
  const preview = previewLenderPayment(
    view.receivers,
    {
      amount: view.freed,
      picked: onlyReceiver ? [receiverId!] : picked,
      receiverId: onlyReceiver ? null : receiverId,
    },
    localizer,
  );
  let error: LenderReopenPreview['error'] =
    preview.error === 'amountRequired' ? null : preview.error;
  if (onlyReceiver && error === 'needsReceiver') error = 'receiverOverflow';
  if (onlyReceiver && error === 'invalidItem') error = 'invalidReceiver';
  if (error === 'overBalance') error = 'nothingToReceive';
  const name = view.receivers.lenderName;
  let note: string | null = null;
  if (error === 'nothingToReceive')
    note = t('debts.lenderReopen.nothingToReceive', {
      name,
      amount: money(view.freed),
    });
  else if (error === 'receiverOverflow' || error === 'needsReceiver')
    note = t('debts.lenderReopen.stillLeft', {
      amount: money(
        preview.error === 'receiverOverflow'
          ? preview.leftover
          : preview.surplus,
      ),
    });
  else if (picked.length === 0 && !receiverId)
    note = t('debts.lenderReopen.oldestFirst', { name });
  return {
    results: preview.results,
    note,
    needsReceiver: error === 'needsReceiver' || error === 'receiverOverflow',
    leftover: preview.leftover,
    error,
    canSave: error === null,
  };
}

/** ReopenLenderPaymentInput: what reopens, and where its money goes. */
export function reopenLenderPaymentInput(
  itemId: string,
  {
    picked,
    receiverId,
  }: { picked: ReadonlyArray<string>; receiverId?: string | null },
): Record<string, unknown> {
  return {
    itemId,
    itemIds: [...new Set(picked)],
    ...(receiverId && { receiverId }),
  };
}

export type LenderPaymentErrorKey =
  | 'debts.lenderPayment.errors.needsReceiver'
  | 'debts.lenderPayment.errors.receiverOverflow'
  | 'debts.lenderPayment.errors.invalidReceiver'
  | 'debts.lenderPayment.errors.invalidItem'
  | 'debts.lenderPayment.errors.overBalance'
  | 'debts.lenderPayment.errors.nothingToReceive'
  | 'debts.lenderPayment.errors.reopenRequired';

const SPLIT_ERRORS: [RegExp, LenderPaymentErrorKey][] = [
  [
    /needsReceiver|choose the payment that receives it/i,
    'debts.lenderPayment.errors.needsReceiver',
  ],
  [
    /receiverOverflow|can't take it all/i,
    'debts.lenderPayment.errors.receiverOverflow',
  ],
  [
    /invalidReceiver|receiving payment must be/i,
    'debts.lenderPayment.errors.invalidReceiver',
  ],
  [
    /invalidItem|chosen payment is not open/i,
    'debts.lenderPayment.errors.invalidItem',
  ],
  [
    /nothingToReceive|no other open payment can take it/i,
    'debts.lenderPayment.errors.nothingToReceive',
  ],
];

/**
 * The message key of an error from recordLenderPayment (API code
 * LENDER_PAYMENT_SPLIT with `extensions.reason`, DEBT_OVERPAYMENT or
 * LENDER_REOPEN_REQUIRED (also reopenLenderPayment / reopenRecurringPayment); the
 * same on the device), or null for any other error.
 */
export function lenderPaymentErrorKey(
  error: unknown,
): LenderPaymentErrorKey | null {
  const e = (error ?? {}) as {
    code?: string;
    reason?: string;
    message?: string;
  };
  if (e.code === 'DEBT_OVERPAYMENT')
    return 'debts.lenderPayment.errors.overBalance';
  if (e.code === 'LENDER_REOPEN_REQUIRED')
    return 'debts.lenderPayment.errors.reopenRequired';
  const text = `${e.reason ?? ''} ${e.message ?? ''}`;
  return SPLIT_ERRORS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/**
 * The lender's open items with their amounts hidden ("ocultar montos"):
 * what is owed, each loan's balance and each item's due and paid labels.
 * Numbers stay, so the dialog still works out the payment.
 */
export function maskLenderPaymentView(
  view: LenderPaymentView,
): LenderPaymentView {
  const items = new Map(
    view.items.map((item) => [item.id, maskRowLabels(item)]),
  );
  return {
    ...view,
    owedLabel: maskMoneyText(view.owedLabel),
    loans: view.loans.map((loan) => ({
      ...maskRowLabels(loan),
      items: loan.items.map(
        (item) => items.get(item.id) ?? maskRowLabels(item),
      ),
    })),
    items: view.items.map((item) => items.get(item.id)!),
  };
}

/** Reopening with the amounts hidden: its note and the receivers' list. */
export function maskLenderReopenView(view: LenderReopenView): LenderReopenView {
  return {
    ...view,
    note: maskMoneyText(view.note),
    receivers: maskLenderPaymentView(view.receivers),
  };
}

/**
 * A preview's texts with their amounts hidden. Only for amounts the user
 * didn't type (linking an expense already recorded, reopening a payment).
 */
export function maskLenderPreview<
  P extends { note: string | null; coversLabel?: string },
>(preview: P): P {
  return {
    ...preview,
    note: maskMoneyLabel(preview.note),
    ...(preview.coversLabel !== undefined
      ? { coversLabel: maskMoneyText(preview.coversLabel) }
      : {}),
  };
}
