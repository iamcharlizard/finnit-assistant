import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Text } from '@finnit/ui-native/components/ui/text';

import { MsiRows } from './msi-rows';
import type { AccountFieldsProps } from './types';

/** A manual credit card's debt, limit, terms (cut-off and payment days, rate) and running purchases in installments. */
export function CreditFields({
  form,
  errors,
  update,
  err,
  showMsiErrors = false,
}: AccountFieldsProps & { showMsiErrors?: boolean }) {
  const tw = useTranslations('accounts.wizard');
  return (
    <>
      <TwView className="gap-1">
        <MoneyInput
          label={tw('debt')}
          value={form.debt}
          onValueChange={(debt) => update({ debt })}
          currency={form.currency}
          error={err(errors.debt)}
        />
        <Text className="px-1 text-xs text-on-surface-variant">
          {tw('debtHint')}
        </Text>
      </TwView>
      <MoneyInput
        label={tw('creditLimit')}
        value={form.creditLimit}
        onValueChange={(creditLimit) => update({ creditLimit })}
        currency={form.currency}
        error={err(errors.creditLimit)}
      />
      <Text weight="bold" className="px-1 text-sm">
        {tw('termsTitle')}
      </Text>
      <TwView className="flex-row gap-3">
        <NumberInput
          className="flex-1"
          label={tw('statementDay')}
          placeholder={tw('dayPlaceholder')}
          value={form.statementDay}
          maxDigits={2}
          onValueChange={(statementDay) => update({ statementDay })}
          error={err(errors.statementDay)}
        />
        <NumberInput
          className="flex-1"
          label={tw('paymentDueDay')}
          placeholder={tw('dayPlaceholder')}
          value={form.paymentDueDay}
          maxDigits={2}
          onValueChange={(paymentDueDay) => update({ paymentDueDay })}
          error={err(errors.paymentDueDay)}
        />
      </TwView>
      <NumberInput
        label={tw('interestRate')}
        placeholder={tw('interestRatePlaceholder')}
        value={form.interestRate}
        onValueChange={(interestRate) => update({ interestRate })}
        decimals={4}
        suffix="%"
        error={err(errors.interestRate)}
      />
      <MsiRows form={form} errors={errors} update={update} err={err} showRowErrors={showMsiErrors} />
    </>
  );
}
