'use client';

import { useTranslations } from 'next-intl';

import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { isFixedTerm } from '@finnit/core/debts/loan-form';
import type { DayKey } from '@finnit/core/finance/dates';
import type { PickerOption } from '@finnit/core/new-entry/options';
import { HistoricalPayments } from '../components/historical-payments';
import { useLoanErrorText, type LoanSectionProps } from './loan-section-props';

/**
 * "Lo que ya pagaste": fixed loans give how many payments; personal loans
 * list each payment (amount, date and account).
 */
export function LoanPaidSection({
  accountItems,
  today,
  ...props
}: LoanSectionProps & { accountItems: PickerOption[]; today: DayKey }) {
  const { form, errors, update } = props;
  const tf = useTranslations('debts.loan');
  const errorText = useLoanErrorText();

  return (
    <section className="flex flex-col gap-3 rounded-card border border-outline p-4">
      <h3 className="text-sm font-bold text-on-background">
        {tf('paidTitle')}
      </h3>
      <p className="text-xs text-on-surface-variant">{tf('paidHint')}</p>
      {isFixedTerm(form.loanType) ? (
        <NumberInput
          maxDigits={4}
          label={tf('installmentsPaid')}
          placeholder="0"
          value={form.installmentsPaid}
          onValueChange={(value) => update({ installmentsPaid: value })}
          error={errorText(errors.installmentsPaid)}
        />
      ) : (
        <HistoricalPayments
          {...props}
          accountItems={accountItems}
          today={today}
        />
      )}
    </section>
  );
}
