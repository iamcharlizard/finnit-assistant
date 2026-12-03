'use client';

import { useTranslations } from 'next-intl';

import { Checkbox } from '@finnit/ui/components/ui/checkbox';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { expectedDeposit } from '@finnit/core/debts/loan-form';
import type { LoanSectionProps } from '../sections/loan-section-props';

/**
 * What reached the account of an institutional loan: worked out from the
 * amount less the opening fee, or typed after ticking "Editar".
 */
export function DepositAmountField({
  form,
  update,
}: Pick<LoanSectionProps, 'form' | 'update'>) {
  const tf = useTranslations('debts.loan');
  const deposit = expectedDeposit(form);

  return (
    <div className="flex flex-col gap-2">
      <MoneyInput
        label={tf('depositAmount')}
        disabled={!form.editDeposit}
        value={
          form.editDeposit
            ? form.depositAmount
            : deposit !== null
              ? deposit.toFixed(2)
              : ''
        }
        onValueChange={(value) => update({ depositAmount: value })}
      />
      <div className="flex items-center gap-3 px-1">
        <Checkbox
          id="loan-edit-deposit"
          checked={form.editDeposit}
          onCheckedChange={(checked) =>
            update({
              editDeposit: checked === true,
              // Start from the computed amount.
              depositAmount:
                checked === true && deposit !== null
                  ? deposit.toFixed(2)
                  : form.depositAmount,
            })
          }
        />
        <label
          htmlFor="loan-edit-deposit"
          className="text-sm text-on-surface-variant"
        >
          {tf('editDeposit')}
        </label>
      </div>
      <p className="px-1 text-xs text-on-surface-variant">
        {tf('depositAmountHint')}
      </p>
    </div>
  );
}
