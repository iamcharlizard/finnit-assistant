import { useTranslations } from 'use-intl';

import { cardInstallmentPreview, cardInstallmentSpan } from '@finnit/core/debts/card-installments';
import { LOAN_INTEREST_MODES } from '@finnit/core/debts/types';
import { shortDate } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { CardInstallmentSectionProps } from './types';

/**
 * With or without interest (mode, rate + VAT, total or installment), and a
 * preview of the installments and the months they span.
 */
export function CardInterestSection({
  form,
  errors,
  update,
  errorText,
  currency,
  accounts,
  hasTerms,
}: CardInstallmentSectionProps & { accounts: ApiAccount[]; hasTerms: boolean }) {
  const { t, locale } = useLocalizer();
  const tf = useTranslations('debts.cardInstallments');
  const money = (n: number) => formatMoney(n, currency, locale);
  const preview = cardInstallmentPreview(form);
  const span = cardInstallmentSpan(form, accounts);

  return (
    <TwView className="gap-4 rounded-3xl border border-outline p-4">
      <ToggleGroup
        accessibilityLabel={tf('interest')}
        value={form.withInterest ? 'with' : 'without'}
        options={[
          { value: 'without', label: tf('noInterest') },
          { value: 'with', label: tf('withInterest') },
        ]}
        onValueChange={(value) => update({ withInterest: value === 'with' })}
      />
      {form.withInterest ? (
        <>
          <Select
            label={t('debts.loan.interestMode')}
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
                label={t('debts.loan.rate')}
                placeholder={t('debts.loan.ratePlaceholder')}
                value={form.rate}
                onValueChange={(rate) => update({ rate })}
                error={errorText(errors.rate)}
              />
              <TwView className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-sm">{t('debts.loan.vat')}</Text>
                <Switch
                  checked={form.includesVat}
                  onCheckedChange={(includesVat) => update({ includesVat })}
                  accessibilityLabel={t('debts.loan.vat')}
                />
              </TwView>
            </>
          ) : null}
          {form.interestMode === 'total_amount' ? (
            <MoneyInput
              label={t('debts.loan.totalToRepay')}
              value={form.totalToRepay}
              currency={currency}
              onValueChange={(totalToRepay) => update({ totalToRepay })}
              error={errorText(errors.totalToRepay)}
            />
          ) : null}
          {form.interestMode === 'installment_amount' ? (
            <MoneyInput
              label={t('debts.loan.installmentAmount')}
              value={form.installmentAmount}
              currency={currency}
              onValueChange={(installmentAmount) => update({ installmentAmount })}
              error={errorText(errors.installmentAmount)}
            />
          ) : null}
        </>
      ) : null}
      {preview ? (
        <TwView accessibilityLiveRegion="polite" className="gap-1 rounded-2xl bg-income-10 p-3">
          <Text className="text-sm">
            {tf('preview', {
              count: Number(form.months),
              amount: money(preview.installmentAmount),
              total: money(preview.totalToRepay),
            })}
            {preview.interest > 0 ? ` · ${tf('previewInterest', { interest: money(preview.interest) })}` : ''}
          </Text>
          {span ? (
            <Text className="text-xs text-on-surface-variant">
              {tf(hasTerms ? 'span' : 'spanNoTerms', {
                first: shortDate(span.first, locale),
                last: shortDate(span.last, locale),
              })}
            </Text>
          ) : null}
        </TwView>
      ) : null}
    </TwView>
  );
}
