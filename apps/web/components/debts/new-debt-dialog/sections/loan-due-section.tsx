'use client';

import { useTranslations } from 'next-intl';

import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { ChargeDueFields } from '@/components/debts/charge-due-fields';
import { SwitchField } from '@/components/finance/switch-field';
import { SelectField } from '@/components/recurring/select-field';
import {
  monthAfter,
  type ChargeDueFields as Due,
} from '@finnit/core/debts/charge-due';
import {
  asksInitialDue,
  initialDueDates,
  loanPreview,
} from '@finnit/core/debts/loan-form';
import { isDayKey, type DayKey } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import { useLoanErrorText, type LoanSectionProps } from './loan-section-props';

/**
 * A personal loan's first amount: "¿Cuándo hay que pagarlo?" (without a
 * deadline, on a date, or at months with the lender's card: payment day,
 * first month, how many months and the interest), with its due dates.
 */
export function LoanDueSection({
  form,
  errors,
  update,
  today,
}: LoanSectionProps & { today: DayKey }) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const errorText = useLoanErrorText();
  if (!asksInitialDue(form)) return null;
  const startDate = isDayKey(form.startDate) ? form.startDate : today;

  function change(patch: Partial<Due>) {
    // The first month starts the month after the money was lent.
    if (patch.when === 'months' && !form.firstMonth)
      patch = { ...patch, firstMonth: monthAfter(startDate) };
    update(patch);
  }

  return (
    <section className="flex flex-col gap-3 rounded-card border border-outline p-4">
      <ChargeDueFields
        value={form}
        method={form.lendingMethod}
        startDate={startDate}
        errors={{
          when: errorText(errors.when),
          dueDate: errorText(errors.dueDate),
          paymentDay: errorText(errors.paymentDay),
          firstMonth: errorText(errors.firstMonth),
        }}
        onChange={change}
        dates={initialDueDates(form)}
        installmentAmount={loanPreview(form)?.installmentAmount ?? null}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberInput
            maxDigits={4}
            label={t('debts.chargeDue.installments')}
            placeholder={tf('installmentsPlaceholder')}
            value={form.installments}
            onValueChange={(installments) => update({ installments })}
            error={errorText(errors.installments)}
          />
          <SelectField
            label={t('debts.charge.interest')}
            value={form.interestMode === 'rate' ? 'rate' : 'total_amount'}
            options={[
              { value: 'total_amount', label: t('debts.charge.interestTotal') },
              { value: 'rate', label: t('debts.charge.interestRate') },
            ]}
            onChange={(interestMode) => update({ interestMode })}
          />
        </div>
        {form.interestMode === 'rate' ? (
          <div className="flex flex-col gap-3">
            <NumberInput
              decimals={4}
              suffix="%"
              label={tf('rate')}
              placeholder={tf('ratePlaceholder')}
              value={form.rate}
              onValueChange={(rate) => update({ rate })}
              error={errorText(errors.rate)}
            />
            <p className="-mt-2 px-1 text-xs text-on-surface-variant">
              {tf('rateHint')}
            </p>
            <SwitchField
              label={tf('vat')}
              checked={form.includesVat}
              onCheckedChange={(includesVat) => update({ includesVat })}
            />
          </div>
        ) : null}
      </ChargeDueFields>
    </section>
  );
}
