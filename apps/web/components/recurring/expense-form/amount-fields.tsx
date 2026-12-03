'use client';

import { useTranslations } from 'next-intl';

import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import { SwitchField } from '@finnit/ui/components/ui/switch-field';

import { CURRENCIES } from '@finnit/core/recurring/types';

import { SelectField } from '../select-field';
import type { ExpenseFieldsProps } from './field-props';

/**
 * The amount and its currency (fixed after creating), what it is in the
 * currency it's charged in, whether it varies and, for installments, how
 * many there are and how many are paid.
 */
export function AmountFields({
  form,
  errors,
  update,
  errorText,
  mode,
}: ExpenseFieldsProps & { mode: 'create' | 'edit' | 'suggestion' }) {
  const tf = useTranslations('recurring.form');
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MoneyInput
          label={tf('amount')}
          currency={form.currency || undefined}
          value={form.amount}
          onValueChange={(value) => update({ amount: value })}
          error={errorText(errors.amount)}
        />
        <SelectField
          label={tf('currency')}
          value={form.currency}
          options={[...new Set<string>([...CURRENCIES, form.currency])].map(
            (currency) => ({ value: currency, label: currency }),
          )}
          onChange={(currency) => update({ currency })}
          disabled={mode !== 'create'}
          hint={mode === 'edit' ? tf('currencyFixed') : undefined}
        />
      </div>
      <OriginalAmountFields
        form={form}
        errors={errors}
        update={update}
        errorText={errorText}
      />
      <SwitchField
        id="recurring-variable"
        label={tf('variable')}
        hint={tf('variableHint')}
        checked={form.isVariableAmount}
        onCheckedChange={(isVariableAmount) => update({ isVariableAmount })}
      />

      {form.kind === 'installment' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberInput
            label={tf('installmentsTotal')}
            maxDigits={3}
            value={form.installmentsTotal}
            onValueChange={(value) => update({ installmentsTotal: value })}
            error={errorText(errors.installmentsTotal)}
          />
          <NumberInput
            label={tf('installmentsPaid')}
            maxDigits={3}
            value={form.installmentsPaid}
            onValueChange={(value) => update({ installmentsPaid: value })}
            error={errorText(errors.installmentsPaid)}
          />
        </div>
      ) : null}
    </>
  );
}

/** An expense charged in another currency: its amount there. */
function OriginalAmountFields({
  form,
  errors,
  update,
  errorText,
}: ExpenseFieldsProps) {
  const tf = useTranslations('recurring.form');
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 px-1 text-sm font-medium text-on-background">
        {tf('originalTitle')}
      </legend>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MoneyInput
          label={tf('originalAmount')}
          currency={
            /^[a-z]{3}$/i.test(form.originalCurrency)
              ? form.originalCurrency.toUpperCase()
              : undefined
          }
          value={form.originalAmount}
          onValueChange={(value) => update({ originalAmount: value })}
          error={errorText(errors.originalAmount)}
        />
        <SelectField
          label={tf('originalCurrency')}
          // Radix's Select can't hold an empty value.
          value={form.originalCurrency.toUpperCase() || 'none'}
          options={[
            { value: 'none', label: '—' },
            ...[
              ...new Set<string>(
                [...CURRENCIES, form.originalCurrency.toUpperCase()].filter(
                  (c) => c && c !== form.currency,
                ),
              ),
            ].map((currency) => ({ value: currency, label: currency })),
          ]}
          onChange={(value) =>
            update({ originalCurrency: value === 'none' ? '' : value })
          }
        />
      </div>
      {errors.originalCurrency ? (
        <p role="alert" className="px-1 text-xs text-expense">
          {errorText(errors.originalCurrency)}
        </p>
      ) : (
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('originalHint')}
        </p>
      )}
    </fieldset>
  );
}
