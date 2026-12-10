'use client';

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
import type { CardInstallmentPrefill } from '@finnit/core/debts/card-installments';
import { depositMismatch } from '@finnit/core/debts/loan-form';
import type { NewDebtKind } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { OtherDebtFields } from '@/components/debts/other-debt-fields';
import { useLocalizer } from '@/lib/i18n/client';
import { DebtKindPicker } from './components/debt-kind-picker';
import { LoanDraftNotice } from './components/loan-draft-notice';
import { CardInstallmentFields } from './sections/card-installment-fields';
import { LoanFields } from './sections/loan-fields';
import { isLoanKind, useNewDebtForm } from './use-new-debt-form';

/**
 * "Nueva deuda", by kind: a loan (institutional with fixed payments,
 * personal that may grow, purchase financing like Kueski or Didi), a
 * purchase on a credit card in monthly installments, or any other debt.
 * With `fingerprint` it turns a recurring suggestion into a loan: the AI's
 * draft fills the form and the detected charges become paid installments.
 * Without `accounts` it loads them (opened away from the debts screen).
 * Mounted while open.
 */
export function NewDebtDialog({
  fingerprint = null,
  initialKind = 'institutional',
  cardPrefill,
  accounts: givenAccounts,
  categories: givenCategories,
  today,
  onClose,
  onSaved,
}: {
  fingerprint?: string | null;
  initialKind?: NewDebtKind;
  /** "Crear compra a meses con este gasto": the expense fills the form. */
  cardPrefill?: CardInstallmentPrefill;
  accounts?: ApiAccount[];
  categories?: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: (id: string, name: string) => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const state = useNewDebtForm({
    fingerprint,
    initialKind,
    cardPrefill,
    givenAccounts,
    givenCategories,
    today,
    onSaved: (id, name) => exit.after(onSaved)(id, name),
  });
  const { kind, loan, saving, loading } = state;
  // Live: the save button stays off while the deposit doesn't add up.
  const mismatch = depositMismatch(loan.form);

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-2xl"
      >
        <form
          onSubmit={state.submit}
          noValidate
          className="flex flex-col gap-6"
        >
          <DialogHeader>
            <DialogTitle>
              {fingerprint ? tf('fromSuggestionTitle') : t('debts.newTitle')}
            </DialogTitle>
            <DialogDescription>
              {fingerprint
                ? tf('fromSuggestionDescription')
                : t('debts.newDescription')}
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="gap-6">
            <LoanDraftNotice loading={loading} draft={state.draft} />
            <DebtKindPicker
              kind={kind}
              onPick={state.pickKind}
              loansOnly={Boolean(fingerprint)}
              disabled={loading}
            />

            {kind === 'card_installments' ? (
              <CardInstallmentFields
                form={state.card.form}
                errors={state.card.errors}
                update={state.card.update}
                updateRow={state.updateCardRow}
                accounts={state.accounts}
                today={today}
                askBalance={state.card.askBalance}
                balanceMissing={state.card.balanceMissing}
              />
            ) : null}
            {kind === 'other' ? (
              <OtherDebtFields
                form={state.other.form}
                errors={state.other.errors}
                update={state.other.update}
                accounts={state.accounts}
                keepAccountId={null}
              />
            ) : null}
            {isLoanKind(kind) ? (
              <LoanFields
                form={loan.form}
                errors={loan.errors}
                update={loan.update}
                merge={state.merge}
                accounts={state.accounts}
                categories={state.categories}
                today={today}
              />
            ) : null}

            {state.hasFieldErrors ? (
              <p role="alert" className="text-[13px] text-expense">
                {tf('fixErrors')}
              </p>
            ) : null}
            {state.submitError ? (
              <p role="alert" className="text-[13px] text-expense">
                {state.submitError}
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
                saving || loading || (isLoanKind(kind) && mismatch !== null)
              }
            >
              {saving
                ? tf('saving')
                : kind === 'card_installments'
                  ? t('debts.cardInstallments.create')
                  : kind === 'other'
                    ? t('debts.form.create')
                    : tf('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
