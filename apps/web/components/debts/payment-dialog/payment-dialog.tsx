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
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { ExpensePicker } from '@/components/loan-links/expense-picker';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { PendingPayment } from '@finnit/core/debts/allocation';
import { debtErrorMessage, registerDebtPayment } from '@finnit/core/debts/api';
import {
  buildPaymentMovement,
  hasErrors,
  validatePaymentForm,
} from '@finnit/core/debts/form';
import { linkLoanPayment } from '@finnit/core/debts/links';
import type { ApiDebt } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { NewPaymentFields } from './components/new-payment-fields';
import { usePaymentForm } from './use-payment-form';

/**
 * Registers a payment: the movement that moved the money (a transfer to a
 * linked credit card, otherwise an expense) and the debt payment linked to
 * it. With `installment` it pays that scheduled payment of a loan (amount
 * prefilled), or links an expense already in the history to it ("Gasto
 * existente": close in amount and date, naming the loan first). Mounted
 * while open.
 */
export function PaymentDialog({
  debt,
  remainingLabel,
  installment,
  pending,
  accounts,
  categories,
  today,
  onClose,
  onSaved,
}: {
  debt: ApiDebt;
  /** What is still owed, formatted. */
  remainingLabel: string;
  installment?: {
    occurrenceId: string;
    amount: number;
    /** The payment's date and amount, formatted (for "Gasto existente"). */
    dateLabel: string;
    amountLabel: string;
  };
  /**
   * Purchase financing and personal loans: the pending payments it can
   * cover (the user picks them; none is a payment to the balance).
   */
  pending?: PendingPayment[];
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('debts.payment');
  const tl = useTranslations('debts.links');
  const [linking, setLinking] = React.useState(false);
  const [linkedId, setLinkedId] = React.useState<string | null>(null);
  const state = usePaymentForm({
    debt,
    installment,
    pending,
    accounts,
    today,
  });
  const { form, mode, sources } = state;
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  async function save(run: () => Promise<unknown>) {
    setSaving(true);
    setSubmitError(null);
    try {
      await run();
      exit.after(onSaved)();
    } catch (error) {
      setSubmitError(debtErrorMessage(error, t));
      setSaving(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (linking) {
      if (!installment || !linkedId) return;
      await save(() =>
        linkLoanPayment(installment.occurrenceId, linkedId, gql),
      );
      return;
    }
    const found = validatePaymentForm(form, {
      remaining: debt.remainingBalance,
      today,
    });
    state.setErrors(found);
    const account = sources.find((a) => a.id === form.accountId);
    if (hasErrors(found) || !account) return;
    await save(() =>
      registerDebtPayment(
        debt.id,
        buildPaymentMovement(form, {
          debt,
          mode,
          account,
          description: tf('movementDescription', { name: debt.name }),
        }),
        gql,
        state.allocating
          ? {
              occurrenceIds: state.chosen,
              // Short or exact: nothing left over to place.
              surplus: state.surplus,
            }
          : { occurrenceId: installment?.occurrenceId },
      ),
    );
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
            <DialogTitle>{tf('title')}</DialogTitle>
            <DialogDescription>
              {tf('description', { name: debt.name, amount: remainingLabel })}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {installment ? (
              <ToggleGroup
                type="single"
                value={linking ? 'existing' : 'new'}
                onValueChange={(value) => {
                  if (!value) return;
                  setLinking(value === 'existing');
                  setSubmitError(null);
                }}
                aria-label={tl('mode.label')}
                className="flex-wrap"
              >
                <ToggleGroupItem value="new">{tl('mode.new')}</ToggleGroupItem>
                <ToggleGroupItem value="existing">
                  {tl('mode.existing')}
                </ToggleGroupItem>
              </ToggleGroup>
            ) : null}
            {linking && installment ? (
              <>
                <p className="px-1 text-sm text-on-surface-variant">
                  {tl('expense.description', {
                    date: installment.dateLabel,
                    amount: installment.amountLabel,
                  })}
                </p>
                <ExpensePicker
                  occurrenceId={installment.occurrenceId}
                  today={today}
                  value={linkedId}
                  onChange={setLinkedId}
                />
              </>
            ) : (
              <NewPaymentFields
                state={state}
                pending={pending}
                categories={categories}
                today={today}
              />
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
            {linking ? (
              <Button
                type="submit"
                variant="secondary"
                disabled={saving || !linkedId}
              >
                {saving ? tl('saving') : tl('expense.submit')}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="secondary"
                disabled={saving || sources.length === 0}
              >
                {saving ? tf('saving') : tf('submit')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
