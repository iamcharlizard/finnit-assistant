import * as React from 'react';
import { useTranslations } from 'use-intl';

import { asksInitialDue, isFixedTerm, loanPreview } from '@finnit/core/debts/loan-form';
import { LOAN_FREQUENCIES, LOAN_INTEREST_MODES } from '@finnit/core/debts/types';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { LoanDueFields } from './loan-due-fields';
import type { LoanSectionProps } from './types';

/**
 * How a loan is paid: installments, frequency and interest for fixed-term
 * loans, or the total and an optional agreed payment for personal ones;
 * the first due date and a preview of the installments.
 */
export function LoanTermsSection({ form, errors, update, errorText }: LoanSectionProps) {
  const { t, locale } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const fixed = isFixedTerm(form.loanType);
  const scheduled = fixed || form.hasSchedule;
  const preview = loanPreview(form);
  // A personal loan at months by rate: the total comes from the rate.
  const byRate = !fixed && asksInitialDue(form) && form.when === 'months' && form.interestMode === 'rate';
  const frequencies = LOAN_FREQUENCIES.map((f) => ({
    value: f,
    label: t(`debts.loanFrequencies.${f}`),
  }));

  return (
    <TwView className="gap-4 rounded-3xl border border-outline p-4">
      <Text weight="bold" className="text-sm">
        {tf('termsTitle')}
      </Text>
      {fixed ? (
        <>
          <NumberInput
            maxDigits={4}
            label={tf('installments')}
            placeholder={tf('installmentsPlaceholder')}
            value={form.installments}
            onValueChange={(installments) => update({ installments })}
            error={errorText(errors.installments)}
          />
          <Select
            label={tf('frequency')}
            options={frequencies}
            value={form.frequency}
            onValueChange={(frequency) => update({ frequency })}
            closeLabel={t('common.close')}
          />
          <Select
            label={tf('interestMode')}
            options={LOAN_INTEREST_MODES.map((mode) => ({
              value: mode,
              label: t(`debts.interestModes.${mode}`),
              hint: t(`debts.interestModeHints.${mode}`),
            }))}
            value={form.interestMode}
            onValueChange={(interestMode) => update({ interestMode })}
            closeLabel={t('common.close')}
          />
          {form.interestMode === 'rate' ? (
            <>
              <NumberInput
                decimals={4}
                suffix="%"
                label={tf('rate')}
                placeholder={tf('ratePlaceholder')}
                value={form.rate}
                onValueChange={(rate) => update({ rate })}
                error={errorText(errors.rate)}
              />
              <SwitchField
                label={tf('vat')}
                hint={tf('vatHint')}
                checked={form.includesVat}
                onCheckedChange={(includesVat) => update({ includesVat })}
              />
            </>
          ) : null}
          {form.interestMode === 'total_amount' ? (
            <MoneyInput
              label={tf('totalToRepay')}
              value={form.totalToRepay}
              onValueChange={(totalToRepay) => update({ totalToRepay })}
              error={errorText(errors.totalToRepay)}
            />
          ) : null}
          {form.interestMode === 'installment_amount' ? (
            <MoneyInput
              label={tf('installmentAmount')}
              value={form.installmentAmount}
              onValueChange={(installmentAmount) => update({ installmentAmount })}
              error={errorText(errors.installmentAmount)}
            />
          ) : null}
        </>
      ) : (
        <>
          {byRate ? null : (
            <MoneyInput
              label={tf('personalTotal')}
              placeholder={tf('personalTotalPlaceholder')}
              value={form.totalToRepay}
              onValueChange={(totalToRepay) => update({ totalToRepay })}
              error={errorText(errors.totalToRepay)}
            />
          )}
          <SwitchField
            label={tf('hasSchedule')}
            hint={tf('hasScheduleHint')}
            checked={form.hasSchedule}
            onCheckedChange={(hasSchedule) => update({ hasSchedule })}
          />
          {form.hasSchedule ? (
            <>
              <MoneyInput
                label={tf('agreedPayment')}
                value={form.installmentAmount}
                onValueChange={(installmentAmount) => update({ installmentAmount })}
                error={errorText(errors.installmentAmount)}
              />
              <Select
                label={tf('frequency')}
                options={frequencies}
                value={form.frequency}
                onValueChange={(frequency) => update({ frequency })}
                closeLabel={t('common.close')}
              />
            </>
          ) : null}
          <LoanDueFields form={form} errors={errors} update={update} errorText={errorText} />
        </>
      )}
      {scheduled ? (
        <DatePicker
          label={tf('firstPaymentDate')}
          value={form.firstPaymentDate || undefined}
          onChange={(day) => update({ firstPaymentDate: day ?? '' })}
          locale={locale}
          error={errorText(errors.firstPaymentDate)}
          closeLabel={t('common.close')}
        />
      ) : null}
      {preview && fixed ? (
        <Text accessibilityLiveRegion="polite" className="rounded-2xl bg-income-10 p-3 text-sm">
          {tf('preview', {
            count: Number(form.installments),
            amount: money(preview.installmentAmount),
            total: money(preview.totalToRepay),
            interest: money(Math.max(0, preview.interest)),
          })}
        </Text>
      ) : null}
    </TwView>
  );
}
