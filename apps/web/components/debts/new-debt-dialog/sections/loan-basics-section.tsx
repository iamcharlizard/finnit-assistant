'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { ContactCombobox } from '@/components/contacts/contact-combobox';
import { MergeSuggestion } from '@/components/debts/merge-suggestion';
import { NAME_MAX } from '@finnit/core/debts/form';
import {
  DESCRIPTION_MAX,
  depositMismatch,
  hasDescription,
} from '@finnit/core/debts/loan-form';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';
import type { MergeState } from '../use-merge-candidates';
import { useLoanErrorText, type LoanSectionProps } from './loan-section-props';

/**
 * What the loan is: its name and lender (joining one already registered
 * with that lender), what the money was for, how much and when, and the
 * opening fee of an institutional loan.
 */
export function LoanBasicsSection({
  form,
  errors,
  update,
  merge,
  today,
}: LoanSectionProps & { merge: MergeState; today: DayKey }) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const locale = useLocale();
  const errorText = useLoanErrorText();
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const mismatch = depositMismatch(form);
  const feeError = mismatch
    ? t('debts.loanValidation.depositMismatch', {
        expected: money(mismatch.expected),
        typed: money(mismatch.typed),
      })
    : errors.openingFee === 'openingFeeInvalid'
      ? t('debts.loanValidation.openingFeeInvalid')
      : undefined;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={tf('name')}
          value={form.name}
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder={tf(`namePlaceholder.${form.loanType}`)}
          onChange={(e) => update({ name: e.target.value })}
          error={errorText(errors.name)}
        />
        {form.loanType === 'personal' ? (
          <ContactCombobox
            label={tf('lender.personal')}
            value={form.lenderContactId}
            name={form.lenderName}
            placeholder={form.lenderName || undefined}
            onChange={(contact) =>
              update({
                lenderContactId: contact?.id ?? '',
                lenderName: contact?.name ?? '',
              })
            }
          />
        ) : (
          <Input
            label={tf(`lender.${form.loanType}`)}
            value={form.lenderName}
            maxLength={NAME_MAX}
            autoComplete="off"
            onChange={(e) => update({ lenderName: e.target.value })}
          />
        )}
      </div>

      {merge.mergeable ? (
        <MergeSuggestion
          candidates={merge.candidates}
          personal={form.loanType === 'personal'}
          chosen={merge.choice}
          onChoose={merge.setChoice}
        />
      ) : null}

      {hasDescription(form.loanType) ? (
        <Input
          label={tf(`description.${form.loanType}`)}
          value={form.description}
          maxLength={DESCRIPTION_MAX}
          autoComplete="off"
          placeholder={tf(`descriptionPlaceholder.${form.loanType}`)}
          onChange={(e) => update({ description: e.target.value })}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <MoneyInput
            label={tf(`principal.${form.loanType}`)}
            value={form.principal}
            onValueChange={(value) => update({ principal: value })}
            error={errorText(errors.principal)}
          />
          {form.loanType === 'personal' ? (
            <p className="px-1 text-xs text-on-surface-variant">
              {tf('principalPersonalHint')}
            </p>
          ) : null}
        </div>
        <DatePicker
          label={tf(`startDate.${form.loanType}`)}
          value={form.startDate || undefined}
          onChange={(day) => update({ startDate: day ?? '' })}
          max={today}
          locale={locale}
          placeholder={tf('datePlaceholder')}
          clearable
          clearLabel={tf('clearDate')}
          error={errorText(errors.startDate)}
        />
      </div>

      {form.loanType === 'institutional' ? (
        <div className="flex flex-col gap-1">
          <MoneyInput
            label={tf('openingFee')}
            value={form.openingFee}
            onValueChange={(value) => update({ openingFee: value })}
            error={feeError}
          />
          <p className="px-1 text-xs text-on-surface-variant">
            {tf('openingFeeHint')}
          </p>
        </div>
      ) : null}
    </>
  );
}
