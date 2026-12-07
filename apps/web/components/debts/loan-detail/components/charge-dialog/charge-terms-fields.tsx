'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import {
  asksFirstPayment,
  asksPaidInstallments,
  chargePreview,
} from '@finnit/core/debts/charge-form';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';
import {
  useChargeErrorText,
  type ChargeFieldProps,
} from './charge-field-props';

/**
 * How the amount is paid back: in how many installments (required for a
 * purchase), with interest as a total or a rate, how many were already
 * paid, when the first one is due, and a preview of the installments.
 */
export function ChargeTermsFields({
  debt,
  form,
  errors,
  update,
}: ChargeFieldProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.charge');
  const locale = useLocale();
  const errorText = useChargeErrorText();
  const purchase = debt.loanType === 'purchase_financing';
  const personal = debt.loanType === 'personal';
  const preview = chargePreview(form, debt.paymentFrequency ?? 'monthly');
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  // A personal loan's amount with a "when": installments only at months.
  const due = form.when;
  const total = (
    <div className="flex flex-col gap-1">
      <MoneyInput
        label={tf('totalToRepay')}
        placeholder={tf('totalPlaceholder')}
        value={form.totalToRepay}
        onValueChange={(value) => update({ totalToRepay: value })}
        error={errorText(errors.totalToRepay)}
      />
      <p className="px-1 text-xs text-on-surface-variant">{tf('totalHint')}</p>
    </div>
  );
  if (due && due !== 'months') return total;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberInput
          maxDigits={4}
          label={
            due
              ? t('debts.chargeDue.installments')
              : purchase
                ? tf('installments')
                : tf('installmentsOptional')
          }
          placeholder={tf('installmentsPlaceholder')}
          value={form.installments}
          onValueChange={(value) => update({ installments: value })}
          error={errorText(errors.installments)}
        />
        {form.installments.trim() ? (
          <SelectField
            label={tf('interest')}
            value={form.interest}
            options={[
              { value: 'total', label: tf('interestTotal') },
              { value: 'rate', label: tf('interestRate') },
            ]}
            onChange={(interest) => update({ interest })}
          />
        ) : null}
      </div>

      {asksPaidInstallments(debt, form) ? (
        <div className="flex flex-col gap-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberInput
              maxDigits={4}
              label={tf('installmentsPaid')}
              placeholder={tf('installmentsPaidPlaceholder')}
              value={form.installmentsPaid}
              onValueChange={(value) => update({ installmentsPaid: value })}
              error={errorText(errors.installmentsPaid)}
            />
          </div>
          <p className="px-1 text-xs text-on-surface-variant">
            {tf('installmentsPaidHint')}
          </p>
        </div>
      ) : null}

      {personal && !due && !form.installments.trim() ? (
        <p className="-mt-2 px-1 text-xs text-on-surface-variant">
          {tf('installmentsHintPersonal')}
        </p>
      ) : null}

      {asksFirstPayment(debt, form) ? (
        <div className="flex flex-col gap-1">
          <DatePicker
            label={tf('firstPayment')}
            value={form.firstPaymentDate || undefined}
            onChange={(day) => update({ firstPaymentDate: day ?? '' })}
            locale={locale}
            placeholder={tf('datePlaceholder')}
            clearable
            clearLabel={t('debts.detail.clearDate')}
            error={errorText(errors.firstPaymentDate)}
          />
          <p className="px-1 text-xs text-on-surface-variant">
            {tf(
              personal && !debt.recurringExpenseId
                ? 'firstPaymentHint'
                : 'firstPaymentHintScheduled',
            )}
          </p>
        </div>
      ) : null}

      {form.interest === 'rate' && form.installments.trim() ? (
        <div className="flex flex-col gap-3">
          <NumberInput
            decimals={4}
            suffix="%"
            label={tf('rate')}
            placeholder={tf('ratePlaceholder')}
            value={form.rate}
            onValueChange={(value) => update({ rate: value })}
            error={errorText(errors.rate)}
          />
          <p className="-mt-2 px-1 text-xs text-on-surface-variant">
            {t('debts.loan.rateHint')}
          </p>
          <SwitchField
            label={tf('vat')}
            checked={form.includesVat}
            onCheckedChange={(includesVat) => update({ includesVat })}
          />
        </div>
      ) : (
        total
      )}

      {preview && !due ? (
        <p
          aria-live="polite"
          className="rounded-input bg-income/10 p-3 text-sm text-on-background"
        >
          {tf('preview', {
            count: Number(form.installments),
            amount: money(preview.installmentAmount),
            total: money(preview.totalToRepay),
          })}
        </p>
      ) : null}
    </>
  );
}
