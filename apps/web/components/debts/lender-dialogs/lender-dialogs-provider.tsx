'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { toast } from '@finnit/ui/components/ui/toaster';

import { LenderPaymentDialog } from '@/components/debts/lender-payment-dialog/lender-payment-dialog';
import { LenderReopenDialog } from '@/components/debts/lender-reopen-dialog/lender-reopen-dialog';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import { debtErrorMessage, loadDebtLender } from '@finnit/core/debts/api';
import type {
  LenderDialogPrefill,
  LenderPaymentMovement,
  LenderTarget,
} from '@finnit/core/debts/lender-payment';
import { todayKey } from '@finnit/core/finance/dates';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { loadLenderMovement } from '@/lib/debts/lender-movement';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** What the caller does once the dialog saved (a toast, a reload). */
interface Done {
  onSaved?: () => void;
  /**
   * Wait before opening (ms): a sheet closing at the same time (e.g.
   * "Nuevo movimiento") gives the focus back first.
   */
  delay?: number;
}

type Open =
  | {
      kind: 'prefill';
      prefill: LenderDialogPrefill;
      accounts: ReadonlyArray<EntryAccount>;
      categories: ReadonlyArray<BudgetCategory>;
      onSaved?: () => void;
    }
  | {
      kind: 'movement';
      target: LenderTarget;
      lenderName: string;
      movement: LenderPaymentMovement & { accountName: string };
      preselect: { debtId: string; dueDate: string; occurrenceId: string };
      onSaved?: () => void;
    }
  | { kind: 'reopen'; itemId: string; onSaved?: () => void };

export interface LenderDialogs {
  /** "Pagar a …" with an expense's data ("Es el pago de…" with another amount). */
  payWithPrefill: (
    prefill: LenderDialogPrefill,
    data: {
      accounts: ReadonlyArray<EntryAccount>;
      categories: ReadonlyArray<BudgetCategory>;
    } & Done,
  ) => void;
  /**
   * "Ligar gasto" on a personal loan's payment the expense doesn't pay
   * exactly: "Pagar a …" with that expense as the payment.
   */
  payWithMovement: (
    payment: {
      debtId: string;
      dueDate: string;
      occurrenceId: string;
      transactionId: string;
    } & Done,
  ) => void;
  /** "Reabrir pago" of a personal loan (its money moves to another payment). */
  reopen: (itemId: string, done?: Done) => void;
}

const LenderDialogsContext = React.createContext<LenderDialogs | null>(null);

/**
 * The lender dialogs screens and "Nuevo movimiento" open from anywhere in
 * the app shell: "Pagar a …" prefilled or with an existing expense, and
 * "Reabrir pago". Saving refreshes the page.
 */
export function LenderDialogsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { t } = useLocalizer();
  const [open, setOpen] = React.useState<Open | null>(null);

  const show = React.useCallback((next: Open, delay = 0) => {
    if (delay > 0) window.setTimeout(() => setOpen(next), delay);
    else setOpen(next);
  }, []);

  const value = React.useMemo<LenderDialogs>(
    () => ({
      payWithPrefill: (prefill, { accounts, categories, onSaved, delay }) =>
        show(
          { kind: 'prefill', prefill, accounts, categories, onSaved },
          delay,
        ),
      payWithMovement: ({ transactionId, onSaved, delay, ...payment }) => {
        Promise.all([
          loadDebtLender(payment.debtId, gql),
          loadLenderMovement(transactionId),
        ])
          .then(([lender, movement]) => {
            if (!lender) return;
            show(
              {
                kind: 'movement',
                ...lender,
                movement,
                preselect: payment,
                onSaved,
              },
              delay,
            );
          })
          .catch((error: unknown) => toast.error(debtErrorMessage(error, t)));
      },
      reopen: (itemId, done) =>
        show({ kind: 'reopen', itemId, onSaved: done?.onSaved }, done?.delay),
    }),
    [show, t],
  );

  const close = () => setOpen(null);
  const saved = () => {
    const after = open?.onSaved;
    setOpen(null);
    router.refresh();
    after?.();
  };

  return (
    <LenderDialogsContext.Provider value={value}>
      {children}
      {open?.kind === 'prefill' ? (
        <LenderPaymentDialog
          target={open.prefill.target}
          lenderName={open.prefill.lenderName}
          prefill={open.prefill}
          accounts={open.accounts}
          categories={[...open.categories]}
          today={todayKey()}
          onClose={close}
          onSaved={saved}
        />
      ) : open?.kind === 'movement' ? (
        <LenderPaymentDialog
          target={open.target}
          lenderName={open.lenderName}
          preselect={open.preselect}
          movement={open.movement}
          accounts={[]}
          categories={[]}
          today={todayKey()}
          onClose={close}
          onSaved={saved}
        />
      ) : open?.kind === 'reopen' ? (
        <LenderReopenDialog
          itemId={open.itemId}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
    </LenderDialogsContext.Provider>
  );
}

/** Opens the lender dialogs (needs the app shell's provider). */
export function useLenderDialogs(): LenderDialogs {
  const dialogs = React.useContext(LenderDialogsContext);
  if (!dialogs) throw new Error('useLenderDialogs needs the app shell');
  return dialogs;
}
