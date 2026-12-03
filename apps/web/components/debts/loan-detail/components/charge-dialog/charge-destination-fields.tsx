'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import { LendingMethodField } from '@/components/debts/lending-method-field';
import { SwitchField } from '@/components/finance/switch-field';
import type { ChargeForm } from '@finnit/core/debts/charge-form';
import { loanAccounts } from '@finnit/core/debts/detail-view';
import { destinationOfMethod } from '@finnit/core/debts/types';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import { useLocalizer } from '@/lib/i18n/client';
import {
  useChargeErrorText,
  type ChargeFieldProps,
} from './charge-field-props';

/**
 * Where the money went: for a personal loan how it was lent, deposited
 * (into an account's balance, counted as income or not, or already spent)
 * or a purchase.
 */
export function ChargeDestinationFields({
  debt,
  form,
  errors,
  update,
  accounts,
}: ChargeFieldProps & { accounts: ApiAccount[] }) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.charge');
  const errorText = useChargeErrorText();
  const accountItems = React.useMemo(
    () => accountOptions(loanAccounts(accounts)),
    [accounts],
  );

  return (
    <>
      {debt.loanType === 'personal' ? (
        <LendingMethodField
          value={form.lendingMethod}
          onChange={(lendingMethod) =>
            update({
              lendingMethod,
              ...(lendingMethod && {
                destination: destinationOfMethod(lendingMethod),
              }),
            })
          }
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <ToggleGroup
          type="single"
          value={form.destination}
          onValueChange={(value) =>
            value && update({ destination: value as ChargeForm['destination'] })
          }
          className="flex-wrap"
        >
          <ToggleGroupItem value="deposit">
            {t('debts.destinations.deposit')}
          </ToggleGroupItem>
          <ToggleGroupItem value="purchase">
            {t('debts.destinations.purchase')}
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="px-1 text-xs text-on-surface-variant">
          {t(`debts.destinationHints.${form.destination}`)}
        </p>
      </div>
      {form.destination === 'deposit' ? (
        <SwitchField
          label={t('debts.loan.addsToBalance')}
          hint={t('debts.loan.addsToBalanceHint')}
          checked={form.depositAddsToBalance}
          onCheckedChange={(depositAddsToBalance) =>
            update({ depositAddsToBalance })
          }
        />
      ) : null}
      {form.destination === 'deposit' && form.depositAddsToBalance ? (
        <>
          <Combobox
            label={tf('depositAccount')}
            options={accountItems}
            value={form.depositAccountId || undefined}
            onChange={(depositAccountId) =>
              update({ depositAccountId: depositAccountId ?? '' })
            }
            placeholder={tf('accountPlaceholder')}
            searchPlaceholder={tf('accountSearch')}
            emptyText={tf('noResults')}
            error={errorText(errors.depositAccountId)}
          />
          <SwitchField
            label={t('debts.loan.countsAsIncome')}
            hint={t('debts.loan.countsAsIncomeHint')}
            checked={form.depositCountsAsIncome}
            onCheckedChange={(depositCountsAsIncome) =>
              update({ depositCountsAsIncome })
            }
          />
        </>
      ) : null}
    </>
  );
}
