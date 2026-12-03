import { useTranslations } from 'use-intl';

import { CURRENCIES } from '@finnit/core/recurring/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { NONE, type ExpenseFormSectionProps } from './types';

/**
 * The amount of a recurring payment: currency (fixed once created), whether
 * it varies, its price in another currency and, for installments, how many.
 */
export function AmountFields({
  form,
  errors,
  update,
  errorText,
  editing,
}: ExpenseFormSectionProps & { editing: boolean }) {
  const tf = useTranslations('recurring.form');
  const tc = useTranslations('common');
  const originalCurrencies = [
    ...new Set<string>(
      [...CURRENCIES, form.originalCurrency.toUpperCase()].filter(
        (c) => c && c !== form.currency,
      ),
    ),
  ];

  return (
    <>
      <TwView className="flex-row gap-3">
        <TwView className="flex-[2]">
          <MoneyInput
            label={tf('amount')}
            currency={form.currency || undefined}
            value={form.amount}
            onValueChange={(amount) => update({ amount })}
            error={errorText(errors.amount)}
          />
        </TwView>
        <TwView className="flex-1">
          <Select
            label={tf('currency')}
            options={[...new Set<string>([...CURRENCIES, form.currency])].map(
              (currency) => ({ value: currency, label: currency }),
            )}
            value={form.currency}
            onValueChange={(currency) => update({ currency })}
            disabled={editing}
            closeLabel={tc('close')}
          />
        </TwView>
      </TwView>
      {editing ? (
        <Text className="-mt-2 px-1 text-xs text-on-surface-variant">
          {tf('currencyFixed')}
        </Text>
      ) : null}
      <TwView className="flex-row items-center justify-between gap-3 px-1">
        <TwView className="flex-1 gap-0.5">
          <Text weight="medium" className="text-sm">
            {tf('variable')}
          </Text>
          <Text className="text-xs text-on-surface-variant">
            {tf('variableHint')}
          </Text>
        </TwView>
        <Switch
          checked={form.isVariableAmount}
          onCheckedChange={(isVariableAmount) => update({ isVariableAmount })}
          accessibilityLabel={tf('variable')}
        />
      </TwView>

      <TwView className="gap-2 rounded-2xl border border-outline p-3">
        <Text weight="medium" className="text-sm">
          {tf('originalTitle')}
        </Text>
        <TwView className="flex-row gap-3">
          <TwView className="flex-[2]">
            <MoneyInput
              label={tf('originalAmount')}
              currency={
                /^[a-z]{3}$/i.test(form.originalCurrency)
                  ? form.originalCurrency.toUpperCase()
                  : undefined
              }
              value={form.originalAmount}
              onValueChange={(originalAmount) => update({ originalAmount })}
              error={errorText(errors.originalAmount)}
            />
          </TwView>
          <TwView className="flex-1">
            <Select
              label={tf('originalCurrency')}
              options={[
                { value: NONE, label: '—' },
                ...originalCurrencies.map((currency) => ({
                  value: currency,
                  label: currency,
                })),
              ]}
              value={form.originalCurrency.toUpperCase() || NONE}
              onValueChange={(value) =>
                update({ originalCurrency: value === NONE ? '' : value })
              }
              error={errorText(errors.originalCurrency)}
              closeLabel={tc('close')}
            />
          </TwView>
        </TwView>
        <Text className="px-1 text-xs text-on-surface-variant">
          {tf('originalHint')}
        </Text>
      </TwView>

      {form.kind === 'installment' ? (
        <TwView className="flex-row gap-3">
          <TwView className="flex-1">
            <NumberInput
              label={tf('installmentsTotal')}
              maxDigits={3}
              value={form.installmentsTotal}
              onValueChange={(installmentsTotal) =>
                update({ installmentsTotal })
              }
              error={errorText(errors.installmentsTotal)}
            />
          </TwView>
          <TwView className="flex-1">
            <NumberInput
              label={tf('installmentsPaid')}
              maxDigits={3}
              value={form.installmentsPaid}
              onValueChange={(installmentsPaid) => update({ installmentsPaid })}
              error={errorText(errors.installmentsPaid)}
            />
          </TwView>
        </TwView>
      ) : null}
    </>
  );
}
