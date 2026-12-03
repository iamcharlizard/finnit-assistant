import * as React from 'react';
import { useTranslations } from 'use-intl';

import { loanAccounts } from '@finnit/core/debts/detail-view';
import { destinationOfMethod, LENDING_METHODS, type LendingMethod } from '@finnit/core/debts/types';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import type { ChargeSectionProps } from './types';

/**
 * How a charge's money was lent (personal loans) and where it went:
 * deposited (to an account's balance or not, as income or not) or a purchase.
 */
export function ChargeDestinationFields({
  personal,
  accounts,
  form,
  errors,
  update,
  errorText,
}: ChargeSectionProps & { personal: boolean; accounts: ApiAccount[] }) {
  const tf = useTranslations('debts.charge');
  const { t } = useLocalizer();
  const accountItems = React.useMemo(() => accountOptions(loanAccounts(accounts)).map(({ value, label }) => ({ value, label })), [accounts]);

  return (
    <>
      {personal ? (
        <Select<LendingMethod>
          label={t('debts.lending.label')}
          title={t('debts.lending.label')}
          options={LENDING_METHODS.map((method) => ({ value: method, label: t(`debts.lending.methods.${method}`) }))}
          value={form.lendingMethod || null}
          onValueChange={(lendingMethod) => update({ lendingMethod, destination: destinationOfMethod(lendingMethod) })}
          closeLabel={t('common.close')}
        />
      ) : null}
      <TwView className="gap-1">
        <ToggleGroup
          options={[
            { value: 'deposit', label: t('debts.destinations.deposit') },
            { value: 'purchase', label: t('debts.destinations.purchase') },
          ]}
          value={form.destination}
          onValueChange={(destination) => update({ destination })}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{t(`debts.destinationHints.${form.destination}`)}</Text>
      </TwView>
      {form.destination === 'deposit' ? (
        <SwitchField
          label={t('debts.loan.addsToBalance')}
          hint={t('debts.loan.addsToBalanceHint')}
          checked={form.depositAddsToBalance}
          onCheckedChange={(depositAddsToBalance) => update({ depositAddsToBalance })}
        />
      ) : null}
      {form.destination === 'deposit' && form.depositAddsToBalance ? (
        <>
          <Select
            label={tf('depositAccount')}
            title={tf('depositAccount')}
            options={accountItems}
            value={form.depositAccountId || null}
            onValueChange={(depositAccountId) => update({ depositAccountId })}
            placeholder={tf('accountPlaceholder')}
            searchable
            searchPlaceholder={tf('accountSearch')}
            emptyLabel={tf('noResults')}
            error={errorText(errors.depositAccountId)}
            closeLabel={t('common.close')}
          />
          <SwitchField
            label={t('debts.loan.countsAsIncome')}
            hint={t('debts.loan.countsAsIncomeHint')}
            checked={form.depositCountsAsIncome}
            onCheckedChange={(depositCountsAsIncome) => update({ depositCountsAsIncome })}
          />
        </>
      ) : null}
    </>
  );
}
