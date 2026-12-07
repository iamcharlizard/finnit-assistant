'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type { BudgetCategory } from '@finnit/core/budgets/types';
import type {
  LenderPaymentMovement,
  LenderTarget,
} from '@finnit/core/debts/lender-payment';
import type { DayKey } from '@finnit/core/finance/dates';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { useLocalizer } from '@/lib/i18n/client';
import { LenderItemsList } from './components/lender-items-list';
import { LenderPaymentFields } from './components/lender-payment-fields';
import { LenderPaymentSummary } from './components/lender-payment-summary';
import {
  useLenderPayment,
  type LenderFormPrefill,
  type LenderPreselect,
} from './use-lender-payment';

/**
 * "Pagar a Oscar": one payment for everything owed to a person on their
 * personal loans (or one loan whose lender is only a name). The user ticks
 * what it covers (nothing = an abono, oldest first), picks the payment
 * that receives what is left over, and records it as one expense. Opened
 * from a scheduled payment, that payment's items start ticked; from an
 * expense with another amount (`prefill`), with its data; from "Ligar
 * gasto" (`movement`), that expense is the payment. Mounted while open.
 */
export function LenderPaymentDialog({
  target,
  lenderName,
  preselect,
  prefill,
  movement,
  accounts,
  categories,
  today,
  onClose,
  onSaved,
}: {
  target: LenderTarget;
  /** Shown while the items load. */
  lenderName: string;
  preselect?: LenderPreselect;
  prefill?: LenderFormPrefill;
  /** An expense already recorded is the payment, with its account's name. */
  movement?: LenderPaymentMovement & { accountName?: string };
  accounts: ReadonlyArray<EntryAccount>;
  categories: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tp = useTranslations('debts.lenderPayment');
  const state = useLenderPayment({
    target,
    preselect,
    prefill,
    movement,
    accounts,
    today,
  });
  const { view, loadError, preview, saving, submitError, existing } = state;
  const empty = view !== null && view.totalDue <= 0;
  // Money left without a receiver still submits: saving points at the picker.
  const blocked = !preview?.canSave && !preview?.needsReceiver;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void state.save(exit.after(onSaved));
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-lg"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {view?.title ?? tp('title', { name: lenderName })}
            </DialogTitle>
            <DialogDescription>
              {view ? view.owedLabel : t('common.loading')}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {loadError ? (
              <p role="alert" className="text-[13px] text-expense">
                {loadError}
              </p>
            ) : empty ? (
              <p className="text-sm text-on-surface-variant">
                {tp('empty', { name: view.lenderName })}
              </p>
            ) : view ? (
              <>
                <LenderItemsList
                  view={view}
                  picked={state.picked}
                  results={preview?.results}
                  receiverId={state.receiverId}
                  onToggle={state.toggle}
                  title={tp('itemsTitle')}
                  hint={tp('itemsHint')}
                />
                <LenderPaymentFields
                  state={state}
                  categories={categories}
                  today={today}
                  accountName={movement?.accountName}
                >
                  <LenderPaymentSummary state={state} />
                </LenderPaymentFields>
              </>
            ) : (
              <p aria-busy className="text-sm text-on-surface-variant">
                {t('common.loading')}
              </p>
            )}

            {submitError ? (
              <p role="alert" className="text-[13px] text-expense">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="secondary"
              disabled={
                saving ||
                !view ||
                empty ||
                (!existing && state.sources.length === 0) ||
                blocked
              }
            >
              {saving
                ? tp('saving')
                : existing
                  ? tp('linkSubmit')
                  : tp('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
