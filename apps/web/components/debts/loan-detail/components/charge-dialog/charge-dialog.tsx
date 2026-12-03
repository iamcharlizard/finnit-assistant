'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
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
import { Input } from '@finnit/ui/components/ui/input';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import {
  addDebtCharge,
  debtErrorMessage,
  updateDebtCharge,
} from '@finnit/core/debts/api';
import {
  addsToBalanceByDefault,
  chargeFormOf,
  newChargeForm,
  validateChargeForm,
  type ChargeForm,
  type ChargeFormErrors,
} from '@finnit/core/debts/charge-form';
import { hasErrors } from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import type { ApiDebt, ApiDebtCharge } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { ChargeDestinationFields } from './charge-destination-fields';
import { useChargeErrorText } from './charge-field-props';
import { ChargeTermsFields } from './charge-terms-fields';

/**
 * More money on a loan: another personal loan (it may be deposited into an
 * account, or bought in installments with the lender's card) or a purchase
 * financed on it, whose installments land on the loan's due dates. With
 * `charge` it edits that one. Mounted while open.
 */
export function ChargeDialog({
  debt,
  charge,
  accounts,
  categories,
  today,
  onClose,
  onSaved,
  editedPayments = false,
}: {
  debt: ApiDebt;
  /** The amount being edited; a new one when missing. */
  charge?: ApiDebtCharge;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
  /** Some open payment of it was changed by hand: new terms would drop that. */
  editedPayments?: boolean;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('debts.charge');
  const locale = useLocale();
  const purchase = debt.loanType === 'purchase_financing';
  const editing = Boolean(charge);
  const [form, setForm] = React.useState<ChargeForm>(() =>
    charge ? chargeFormOf(charge) : newChargeForm(debt, today),
  );
  const [errors, setErrors] = React.useState<ChargeFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );
  const errorText = useChargeErrorText();

  // Until the user decides, old money starts off the balance (spent).
  const balanceChosen = React.useRef(editing);

  function update(patch: Partial<ChargeForm>) {
    if (patch.depositAddsToBalance !== undefined) balanceChosen.current = true;
    else if (patch.date !== undefined && !balanceChosen.current)
      patch = {
        ...patch,
        depositAddsToBalance: addsToBalanceByDefault(patch.date, today),
      };
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => clearFieldErrors(current, patch));
  }

  const guard = useConflictGuard(
    'DebtCharge',
    charge?.id ?? null,
    charge?.version,
    charge as Record<string, unknown> | undefined,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateChargeForm(form, {
      today,
      needsInstallments: purchase,
    });
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    setSubmitError(null);
    try {
      if (charge) await guard((run) => updateDebtCharge(form, charge.id, run));
      else await addDebtCharge(form, debt.id, gql);
      exit.after(onSaved)();
    } catch (error) {
      if (isConflictReloaded(error)) return exit.close(onClose);
      setSubmitError(debtErrorMessage(error, t));
      setSaving(false);
    }
  }

  const fieldProps = { debt, form, errors, update };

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
              {editing
                ? tf(purchase ? 'editPurchaseTitle' : 'editTitle')
                : tf(purchase ? 'purchaseTitle' : 'title')}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? tf('editDescription', { name: debt.name })
                : purchase
                  ? tf('purchaseDescription', { name: debt.name })
                  : tf('description', { name: debt.name })}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {editedPayments ? (
              <p
                role="alert"
                className="rounded-input bg-highlight/10 p-3 text-sm text-on-background"
              >
                {t('debts.chargeSchedule.termsWarning')}
              </p>
            ) : null}
            <Input
              label={tf('descriptionLabel')}
              value={form.description}
              maxLength={200}
              autoComplete="off"
              placeholder={
                purchase ? tf('purchasePlaceholder') : tf('placeholder')
              }
              onChange={(e) => update({ description: e.target.value })}
            />
            <div className="flex flex-col gap-1">
              <Combobox
                label={tf('purpose')}
                options={categoryItems}
                value={form.purposeCategoryId || undefined}
                onChange={(purposeCategoryId) =>
                  update({ purposeCategoryId: purposeCategoryId ?? '' })
                }
                placeholder={tf('purposePlaceholder')}
                searchPlaceholder={tf('purposeSearch')}
                emptyText={tf('noResults')}
                clearable
              />
              <p className="px-1 text-xs text-on-surface-variant">
                {tf('purposeHint')}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <MoneyInput
                label={purchase ? tf('purchaseAmount') : tf('amount')}
                value={form.principal}
                onValueChange={(value) => update({ principal: value })}
                error={errorText(errors.principal)}
              />
              <DatePicker
                label={tf('date')}
                value={form.date || undefined}
                onChange={(day) => update({ date: day ?? '' })}
                max={today}
                locale={locale}
                placeholder={tf('datePlaceholder')}
                required
                error={errorText(errors.date)}
              />
            </div>

            <ChargeTermsFields {...fieldProps} />
            <ChargeDestinationFields {...fieldProps} accounts={accounts} />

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
            <Button type="submit" variant="secondary" disabled={saving}>
              {saving ? tf('saving') : editing ? tf('save') : tf('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
