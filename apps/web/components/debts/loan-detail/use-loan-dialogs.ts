'use client';

import * as React from 'react';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';
import type { ApiDebtDetail } from '@finnit/core/debts/types';

/**
 * The purchase dialogs open one at a time: a purchase's payments, what one
 * payment of the loan covers, or one installment being edited (closing it
 * goes back to where it was opened from).
 */
export type Panel =
  | { kind: 'charge'; chargeId: string }
  | { kind: 'parts'; rowKey: string }
  | {
      kind: 'installment';
      chargeId: string;
      installmentId: string;
      back: Panel | null;
    };

/**
 * Which of the loan's dialogs is open: paying (maybe one scheduled
 * payment), adding or editing an amount, moving, editing, linking,
 * unlinking or reopening a payment, and the purchase panels. A purchase just added
 * opens its payments once it shows up in the refreshed loan.
 */
export function useLoanDialogs(debt: ApiDebtDetail) {
  const [paying, setPaying] = React.useState<{ row?: ScheduleRow } | null>(
    null,
  );
  // A new amount (true) or the id of the one being edited.
  const [adding, setAdding] = React.useState<boolean | string>(false);
  const [panel, setPanel] = React.useState<Panel | null>(null);
  // A purchase just added: its payments open once it shows up.
  const [openNewFrom, setOpenNewFrom] = React.useState<Set<string> | null>(
    null,
  );
  const [moving, setMoving] = React.useState<ScheduleRow | null>(null);
  const [editingRow, setEditingRow] = React.useState<ScheduleRow | null>(null);
  const [linkingRow, setLinkingRow] = React.useState<ScheduleRow | null>(null);
  const [unlinkingRow, setUnlinkingRow] = React.useState<ScheduleRow | null>(
    null,
  );
  // A personal loan's installment or payment being reopened.
  const [reopening, setReopening] = React.useState<string | null>(null);

  // Set while rendering (React's "adjust state when data changes"): the
  // new purchase showed up in the refreshed loan.
  const added = openNewFrom
    ? debt.charges.find((c) => !openNewFrom.has(c.id))
    : undefined;
  if (added) {
    setOpenNewFrom(null);
    // Only a purchase paid in installments has payments to adjust.
    if (added.installments) setPanel({ kind: 'charge', chargeId: added.id });
  }

  return {
    paying,
    setPaying,
    adding,
    setAdding,
    panel,
    setPanel,
    /** After saving a new purchase: open its payments once it shows up. */
    awaitNewCharge: () =>
      setOpenNewFrom(new Set(debt.charges.map((c) => c.id))),
    moving,
    setMoving,
    editingRow,
    setEditingRow,
    linkingRow,
    setLinkingRow,
    unlinkingRow,
    setUnlinkingRow,
    reopening,
    /** "Reabrir pago" of a personal loan's installment or payment. */
    reopen: (itemId: string | null) => setReopening(itemId),
  };
}

export type LoanDialogs = ReturnType<typeof useLoanDialogs>;
