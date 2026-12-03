'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';

import { isFixedTerm, loanPreview } from '@finnit/core/debts/loan-form';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { FixedTermsFields } from '../components/fixed-terms-fields';
import { OpenTermsFields } from '../components/open-terms-fields';
import { useLoanErrorText, type LoanSectionProps } from './loan-section-props';

/**
 * "Condiciones": fixed payments (institutional, purchase financing) or a
 * personal loan's total and optional schedule, the first payment's date
 * and a preview of the payments.
 */
export function LoanTermsSection(props: LoanSectionProps) {
  const { form, errors, update } = props;
  const tf = useTranslations('debts.loan');
  const locale = useLocale();
  const errorText = useLoanErrorText();
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const fixed = isFixedTerm(form.loanType);
  const scheduled = fixed || form.hasSchedule;
  const preview = loanPreview(form);

  return (
    <section className="flex flex-col gap-4 rounded-card border border-outline p-4">
      <h3 className="text-sm font-bold text-on-background">
        {tf('termsTitle')}
      </h3>

      {fixed ? <FixedTermsFields {...props} /> : <OpenTermsFields {...props} />}

      {scheduled ? (
        <DatePicker
          label={tf('firstPaymentDate')}
          value={form.firstPaymentDate || undefined}
          onChange={(day) => update({ firstPaymentDate: day ?? '' })}
          locale={locale}
          placeholder={tf('datePlaceholder')}
          required
          error={errorText(errors.firstPaymentDate)}
        />
      ) : null}

      {preview && fixed ? (
        <p
          aria-live="polite"
          className="rounded-input bg-income/10 p-3 text-sm text-on-background"
        >
          {tf('preview', {
            count: Number(form.installments),
            amount: money(preview.installmentAmount),
            total: money(preview.totalToRepay),
            interest: money(Math.max(0, preview.interest)),
          })}
          {preview.fees
            ? ` · ${tf('previewFees', { fees: money(preview.fees) })}`
            : null}
        </p>
      ) : null}
    </section>
  );
}
