import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { LoanSectionProps } from './types';

/**
 * Where a loan's money went: deposited (and whether it reached an
 * account's balance, which one, and if it counts as income) or a purchase.
 */
export function LoanDestinationSection({
  form,
  errors,
  update,
  errorText,
  accountItems,
}: LoanSectionProps & { accountItems: { value: string; label: string }[] }) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');

  return (
    <TwView className="gap-3 rounded-3xl border border-outline p-4">
      <Text weight="bold" className="text-sm">
        {tf('destinationTitle')}
      </Text>
      <ToggleGroup
        accessibilityLabel={tf('destinationTitle')}
        value={form.destination}
        options={[
          { value: 'deposit', label: t('debts.destinations.deposit') },
          { value: 'purchase', label: t('debts.destinations.purchase') },
        ]}
        onValueChange={(destination) => update({ destination })}
      />
      <Text className="px-1 text-xs text-on-surface-variant">
        {t(`debts.destinationHints.${form.destination}`)}
      </Text>
      {form.destination === 'deposit' ? (
        <SwitchField
          label={tf('addsToBalance')}
          hint={tf('addsToBalanceHint')}
          checked={form.depositAddsToBalance}
          onCheckedChange={(depositAddsToBalance) => update({ depositAddsToBalance })}
        />
      ) : null}
      {form.destination === 'deposit' && form.depositAddsToBalance ? (
        <>
          <Select
            label={tf('depositAccount')}
            options={accountItems}
            value={form.depositAccountId || null}
            onValueChange={(depositAccountId) => update({ depositAccountId })}
            placeholder={tf('accountPlaceholder')}
            error={errorText(errors.depositAccountId)}
            closeLabel={t('common.close')}
          />
          <SwitchField
            label={tf('countsAsIncome')}
            hint={tf('countsAsIncomeHint')}
            checked={form.depositCountsAsIncome}
            onCheckedChange={(depositCountsAsIncome) => update({ depositCountsAsIncome })}
          />
        </>
      ) : null}
    </TwView>
  );
}
