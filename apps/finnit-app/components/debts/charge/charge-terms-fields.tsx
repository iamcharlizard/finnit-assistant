import { useTranslations } from 'use-intl';

import { chargeDueDates } from '@finnit/core/debts/charge-due';
import { asksFirstPayment, asksPaidInstallments, chargePreview } from '@finnit/core/debts/charge-form';
import type { ApiDebt } from '@finnit/core/debts/types';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { ChargeDueFields, ChargeDuePreview } from '@/components/debts/charge-due-fields';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { ChargeSectionProps } from './types';

/**
 * A charge's own terms: installments, interest (total, or rate + VAT),
 * those already paid, the first due date and a preview. A personal loan's
 * amount (no agreed payment) asks "¿Cuándo hay que pagarlo?" instead:
 * installments and interest only at months.
 */
export function ChargeTermsFields({ debt, form, errors, update, errorText }: ChargeSectionProps & { debt: ApiDebt }) {
  const tf = useTranslations('debts.charge');
  const { t, locale } = useLocalizer();
  const purchase = debt.loanType === 'purchase_financing';
  const personal = debt.loanType === 'personal';
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const due = form.when !== null;
  const months = !due || form.when === 'months';
  const preview = chargePreview(form, due ? 'monthly' : (debt.paymentFrequency ?? 'monthly'));
  const withInstallments = months && Boolean(form.installments.trim());
  const count = Number(form.installments) || null;

  return (
    <>
      {form.when ? (
        <ChargeDueFields
          fields={{ ...form, when: form.when }}
          method={form.lendingMethod}
          from={form.date}
          onChange={update}
          errors={{
            when: errorText(errors.when),
            dueDate: errorText(errors.dueDate),
            paymentDay: errorText(errors.paymentDay),
            firstMonth: errorText(errors.firstMonth),
          }}
        />
      ) : null}
      {months ? (
        <NumberInput
          maxDigits={4}
          label={due ? t('debts.chargeDue.installments') : purchase ? tf('installments') : tf('installmentsOptional')}
          placeholder={tf('installmentsPlaceholder')}
          value={form.installments}
          onValueChange={(installments) => update({ installments })}
          error={errorText(errors.installments)}
        />
      ) : null}
      {personal && !due && !withInstallments ? <Text className="-mt-2 text-xs text-on-surface-variant">{tf('installmentsHintPersonal')}</Text> : null}
      {withInstallments ? (
        <ToggleGroup
          options={[
            { value: 'total', label: tf('interestTotal') },
            { value: 'rate', label: tf('interestRate') },
          ]}
          value={form.interest}
          onValueChange={(interest) => update({ interest })}
          accessibilityLabel={tf('interest')}
        />
      ) : null}
      {withInstallments && form.interest === 'rate' ? (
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
          <SwitchField label={tf('vat')} checked={form.includesVat} onCheckedChange={(includesVat) => update({ includesVat })} />
        </>
      ) : (
        <TwView className="gap-1">
          <MoneyInput
            label={tf('totalToRepay')}
            placeholder={tf('totalPlaceholder')}
            value={form.totalToRepay}
            onValueChange={(totalToRepay) => update({ totalToRepay })}
            error={errorText(errors.totalToRepay)}
          />
          <Text className="px-1 text-xs text-on-surface-variant">{tf('totalHint')}</Text>
        </TwView>
      )}
      {asksPaidInstallments(debt, form) ? (
        <TwView className="gap-1">
          <NumberInput
            maxDigits={4}
            label={tf('installmentsPaid')}
            placeholder={tf('installmentsPaidPlaceholder')}
            value={form.installmentsPaid}
            onValueChange={(installmentsPaid) => update({ installmentsPaid })}
            error={errorText(errors.installmentsPaid)}
          />
          <Text className="px-1 text-xs text-on-surface-variant">{tf('installmentsPaidHint')}</Text>
        </TwView>
      ) : null}
      {asksFirstPayment(debt, form) ? (
        <TwView className="gap-1">
          <DatePicker
            label={tf('firstPayment')}
            value={form.firstPaymentDate || undefined}
            onChange={(day) => update({ firstPaymentDate: day ?? '' })}
            locale={locale}
            clearable
            clearLabel={t('debts.detail.clearDate')}
            error={errorText(errors.firstPaymentDate)}
            closeLabel={t('common.close')}
          />
          <Text className="px-1 text-xs text-on-surface-variant">
            {tf(personal && !debt.recurringExpenseId ? 'firstPaymentHint' : 'firstPaymentHintScheduled')}
          </Text>
        </TwView>
      ) : null}
      {due && form.when === 'months' ? (
        <ChargeDuePreview dates={chargeDueDates({ ...form, when: 'months' }, count)} amount={preview?.installmentAmount ?? null} />
      ) : null}
      {preview && !due ? (
        <Text accessibilityLiveRegion="polite" className="rounded-input bg-income-10 p-3 text-sm">
          {tf('preview', { count: Number(form.installments), amount: money(preview.installmentAmount), total: money(preview.totalToRepay) })}
        </Text>
      ) : null}
    </>
  );
}
