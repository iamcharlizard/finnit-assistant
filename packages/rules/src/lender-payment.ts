/**
 * One payment to a person: everything owed to them (all their personal
 * loans) as payable items, and how an amount splits over the ones the user
 * ticked. Pure: the API saves what `allocateToItems` returns and the apps
 * preview it (and a device offline applies it) with the same function.
 *
 * Items are a charge's installments (personal loans scheduled by their
 * charges) or a loan's open scheduled payments (loans with an agreed
 * periodic payment).
 */
import type { Num } from './debt-ledger';

const toCents = (n: number) => Math.round(n * 100);
const fromCents = (n: number) => n / 100;

/** 'YYYY-MM-DD' of a date (Date at UTC midnight or an ISO string); null stays null. */
export function dayOf(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  return typeof value === 'string'
    ? value.slice(0, 10)
    : value.toISOString().slice(0, 10);
}

/** What the allocation needs to know about an item. */
export interface PayableItem {
  id: string;
  debtId: string;
  /** Still due on it. */
  due: number;
  dueDate: Date | string | null;
}

/** Dated first (oldest first), undated last; ties keep the given order. */
export function sortPayable<T extends Pick<PayableItem, 'dueDate'>>(
  items: ReadonlyArray<T>,
): T[] {
  return items
    .map((item, index) => ({ item, index, day: dayOf(item.dueDate) }))
    .sort((a, b) => {
      if (a.day !== b.day) {
        if (a.day === null) return 1;
        if (b.day === null) return -1;
        return a.day < b.day ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

export type ItemsAllocationError =
  /** Money is left after the ticked items: pick the payment that receives it. */
  | 'needsReceiver'
  /** The receiver can't take everything left: pick another one too. */
  | 'receiverOverflow'
  /** The receiver is unknown, settled or among the ticked ones. */
  | 'invalidReceiver'
  /** A ticked item is unknown or settled. */
  | 'invalidItem'
  /** More than everything owed. */
  | 'overBalance';

export interface ItemsAllocation {
  allocations: {
    id: string;
    debtId: string;
    amount: number;
    settles: boolean;
  }[];
  /** Beyond the items, per loan: lowers its balance only (loans with an agreed payment). */
  extras: { debtId: string; amount: number }[];
  /** Per loan: everything this payment gives it (its DebtPayment's amount). */
  byDebt: { debtId: string; amount: number }[];
  /** Due on the ticked items that the amount didn't reach. */
  shortfall: number;
  /** Left after the ticked items, before the receiver. */
  surplus: number;
  /** Not placed anywhere (must be 0 to save). */
  leftover: number;
  /** The item that stays paid in part, if any. */
  partialId: string | null;
  error: ItemsAllocationError | null;
}

export interface AllocateToItemsInput {
  amount: number;
  /** Every open item of the person's loans. */
  items: ReadonlyArray<PayableItem>;
  /** The ones ticked; empty = a free payment (abono), oldest first. */
  picked: ReadonlyArray<string>;
  /** With ticked items: the one that receives what is left. */
  receiverId?: string | null;
  /**
   * Abono only: what each loan owes beyond its items (loans with an agreed
   * payment), given after every item.
   */
  extras?: ReadonlyArray<{ debtId: string; amount: number }>;
}

/**
 * Splits a payment: the ticked items in date order (undated last); what is
 * left goes only to `receiverId` (it may stay paid in part); more than that
 * is an error (the user picks another receiver). Nothing ticked: oldest
 * first over every item, then the loans' `extras`; more than everything
 * owed is an error.
 */
export function allocateToItems(input: AllocateToItemsInput): ItemsAllocation {
  const open = input.items.filter((item) => toCents(item.due) > 0);
  const byId = new Map(open.map((item) => [item.id, item]));
  let left = toCents(Math.max(0, input.amount));
  const allocations: ItemsAllocation['allocations'] = [];
  const extras: ItemsAllocation['extras'] = [];
  let partialId: string | null = null;
  let error: ItemsAllocationError | null = null;

  const give = (item: PayableItem) => {
    const due = toCents(item.due);
    if (left <= 0 || due <= 0) return;
    const part = Math.min(left, due);
    allocations.push({
      id: item.id,
      debtId: item.debtId,
      amount: fromCents(part),
      settles: part >= due,
    });
    if (part < due) partialId = item.id;
    left -= part;
  };

  const pickedSet = new Set(input.picked);
  let shortfall = 0;
  let surplus = 0;
  if (pickedSet.size > 0) {
    if ([...pickedSet].some((id) => !byId.has(id))) error = 'invalidItem';
    const picked = sortPayable(open.filter((item) => pickedSet.has(item.id)));
    const owed = picked.reduce((sum, item) => sum + toCents(item.due), 0);
    picked.forEach(give);
    shortfall = Math.max(0, owed - toCents(input.amount));
    surplus = left;
    if (left > 0 && !error) {
      const receiver = input.receiverId
        ? byId.get(input.receiverId)
        : undefined;
      if (!input.receiverId) error = 'needsReceiver';
      else if (!receiver || pickedSet.has(receiver.id))
        error = 'invalidReceiver';
      else {
        give(receiver);
        if (left > 0) error = 'receiverOverflow';
      }
    }
  } else {
    sortPayable(open).forEach(give);
    for (const extra of input.extras ?? []) {
      const part = Math.min(left, toCents(extra.amount));
      if (part <= 0) continue;
      extras.push({ debtId: extra.debtId, amount: fromCents(part) });
      left -= part;
    }
    if (left > 0) error = 'overBalance';
  }

  const totals = new Map<string, number>();
  for (const part of [...allocations, ...extras]) {
    totals.set(
      part.debtId,
      (totals.get(part.debtId) ?? 0) + toCents(part.amount),
    );
  }
  return {
    allocations,
    extras,
    byDebt: [...totals.entries()].map(([debtId, amount]) => ({
      debtId,
      amount: fromCents(amount),
    })),
    shortfall: fromCents(shortfall),
    surplus: fromCents(surplus),
    leftover: fromCents(left),
    partialId,
    error,
  };
}

// ── Moving money off reopened items ─────────────────────────────────────

/** Money a reopened item had: which loan payment put it there. */
export interface FreedMoney {
  paymentId: string;
  debtId: string;
  amount: number;
}

/** A piece of freed money placed again: on an item, or (itemId null) on a loan's balance only. */
export interface MoneyMove {
  /** The loan payment the money comes from. */
  paymentId: string;
  fromDebtId: string;
  toDebtId: string;
  itemId: string | null;
  amount: number;
  /** The item ends up fully paid. */
  settles: boolean;
}

export type ReopenMoveError =
  | Exclude<ItemsAllocationError, 'overBalance'>
  /** No other open item (or loan balance) can take the money. */
  | 'nothingToReceive';

export interface ReopenMovePlan {
  /** Everything the reopened items had. */
  amount: number;
  moves: MoneyMove[];
  allocation: ItemsAllocation;
  /** Left after the ticked items, before the receiver. */
  surplus: number;
  leftover: number;
  error: ReopenMoveError | null;
}

/**
 * Where the money of reopened items goes (the movement and what is owed in
 * total stay): `itemIds` filled in date order and the rest to `receiverId`
 * (like a payment); only `receiverId`: all of it there (it may stay paid in
 * part; more than it takes is `receiverOverflow`); neither: oldest first
 * over `items` (the person's other open items), then the loans' `extras`.
 * Each placed part says which loan payment it comes from: a loan's own
 * money stays on that loan first.
 */
export function planReopenMove(input: {
  freed: ReadonlyArray<FreedMoney>;
  /** The person's open items, without the reopened ones. */
  items: ReadonlyArray<PayableItem>;
  itemIds?: ReadonlyArray<string> | null;
  receiverId?: string | null;
  extras?: ReadonlyArray<{ debtId: string; amount: number }>;
}): ReopenMovePlan {
  const amount = fromCents(
    input.freed.reduce((sum, f) => sum + toCents(f.amount), 0),
  );
  const picked = [...new Set(input.itemIds ?? [])].filter(Boolean);
  let allocation: ItemsAllocation;
  let error: ReopenMoveError | null;
  if (picked.length === 0 && input.receiverId) {
    allocation = allocateToItems({
      amount,
      items: input.items,
      picked: [input.receiverId],
    });
    if (allocation.error === 'needsReceiver') error = 'receiverOverflow';
    else if (allocation.error === 'invalidItem') error = 'invalidReceiver';
    else if (allocation.error === 'overBalance') error = 'nothingToReceive';
    else error = allocation.error;
  } else if (picked.length > 0) {
    allocation = allocateToItems({
      amount,
      items: input.items,
      picked,
      receiverId: input.receiverId ?? null,
    });
    error =
      allocation.error === 'overBalance'
        ? 'nothingToReceive'
        : allocation.error;
  } else {
    allocation = allocateToItems({
      amount,
      items: input.items,
      picked: [],
      extras: input.extras,
    });
    error = allocation.error ? 'nothingToReceive' : null;
  }

  const moves: MoneyMove[] = [];
  if (!error) {
    const sources = input.freed.map((f) => ({ ...f, left: toCents(f.amount) }));
    const targets = [
      ...allocation.allocations.map((a) => ({
        itemId: a.id as string | null,
        debtId: a.debtId,
        cents: toCents(a.amount),
        settles: a.settles,
      })),
      ...allocation.extras.map((e) => ({
        itemId: null as string | null,
        debtId: e.debtId,
        cents: toCents(e.amount),
        settles: false,
      })),
    ];
    for (const target of targets) {
      // The same loan's money first: fewer payments move between loans.
      const order = [
        ...sources.filter((s) => s.debtId === target.debtId),
        ...sources.filter((s) => s.debtId !== target.debtId),
      ];
      for (const source of order) {
        if (target.cents <= 0) break;
        const part = Math.min(source.left, target.cents);
        if (part <= 0) continue;
        moves.push({
          paymentId: source.paymentId,
          fromDebtId: source.debtId,
          toDebtId: target.debtId,
          itemId: target.itemId,
          amount: fromCents(part),
          settles: target.settles,
        });
        source.left -= part;
        target.cents -= part;
      }
    }
  }
  return {
    amount,
    moves,
    allocation,
    surplus: allocation.surplus,
    leftover: allocation.leftover,
    error,
  };
}

// ── The person's loans as items ──────────────────────────────────────────

export interface LenderLoanInput {
  id: string;
  name: string;
  description?: string | null;
  installmentAmount: Num | null;
  /** What is still owed on the loan. */
  balance: number;
  charges: {
    id: string;
    date: Date | string;
    description: string | null;
    installments: number | null;
    schedule: {
      id: string;
      number: number;
      dueDate: Date | string | null;
      amount: Num;
      paidAmount: Num;
    }[];
  }[];
  /** Its schedule's open payments (loans with an agreed payment). */
  occurrences: {
    id: string;
    dueDate: Date | string;
    expectedAmount: Num;
    paidAmount: Num;
    status: string;
  }[];
}

export interface LenderItem {
  id: string;
  kind: 'installment' | 'occurrence';
  debtId: string;
  chargeId: string | null;
  /** What it is for (the charge's description; the loan's name for scheduled payments). */
  description: string | null;
  number: number;
  of: number;
  /** 'YYYY-MM-DD'; null = without deadline. */
  dueDate: string | null;
  amount: number;
  paid: number;
  due: number;
  overdue: boolean;
}

export interface LenderLoanItems {
  debtId: string;
  name: string;
  balance: number;
  /** Owed beyond its items (loans with an agreed payment): abonos only. */
  extra: number;
  items: LenderItem[];
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Whether a loan's payments go to its charges' installments (no agreed payment). */
export const paysByInstallments = (loan: { installmentAmount: Num | null }) =>
  loan.installmentAmount === null || loan.installmentAmount === undefined;

/**
 * The open items of a person's loans, each loan's in date order (undated
 * last); `today` ('YYYY-MM-DD') decides what is overdue (from the day after
 * its due date).
 */
export function lenderItemsOf(
  loans: ReadonlyArray<LenderLoanInput>,
  today: string,
): LenderLoanItems[] {
  return loans.map((loan) => {
    const items: LenderItem[] = [];
    if (paysByInstallments(loan)) {
      const charges = [...loan.charges].sort((a, b) =>
        dayOf(a.date)! < dayOf(b.date)!
          ? -1
          : dayOf(a.date)! > dayOf(b.date)!
            ? 1
            : 0,
      );
      for (const charge of charges) {
        const rows = [...charge.schedule].sort((a, b) => a.number - b.number);
        const of = Math.max(charge.installments ?? 1, rows.length);
        for (const row of rows) {
          const amount = cents(Number(row.amount));
          const paid = Math.min(amount, cents(Number(row.paidAmount)));
          const due = cents(amount - paid);
          if (due <= 0) continue;
          const dueDate = dayOf(row.dueDate);
          items.push({
            id: row.id,
            kind: 'installment',
            debtId: loan.id,
            chargeId: charge.id,
            description: charge.description,
            number: row.number,
            of,
            dueDate,
            amount,
            paid,
            due,
            overdue: dueDate !== null && dueDate < today,
          });
        }
      }
    } else {
      const open = loan.occurrences.filter(
        (o) => o.status === 'upcoming' || o.status === 'missed',
      );
      open.forEach((o) => {
        const amount = cents(Number(o.expectedAmount));
        const paid = Math.min(amount, cents(Number(o.paidAmount)));
        const due = cents(amount - paid);
        if (due <= 0) return;
        const dueDate = dayOf(o.dueDate);
        items.push({
          id: o.id,
          kind: 'occurrence',
          debtId: loan.id,
          chargeId: null,
          description: loan.name,
          number: 0,
          of: 0,
          dueDate,
          amount,
          paid,
          due,
          overdue: dueDate !== null && dueDate < today,
        });
      });
    }
    const sorted = sortPayable(items);
    const onItems = cents(sorted.reduce((sum, item) => sum + item.due, 0));
    return {
      debtId: loan.id,
      name: loan.name,
      balance: cents(loan.balance),
      extra: Math.max(0, cents(loan.balance - onItems)),
      items: sorted,
    };
  });
}
