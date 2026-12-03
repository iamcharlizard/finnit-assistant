'use client';

import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import { SwitchField } from '@/components/finance/switch-field';
import { LendingMethodField } from '@/components/debts/lending-method-field';
import type { LoanForm } from '@finnit/core/debts/loan-form';
import { destinationOfMethod } from '@finnit/core/debts/types';
import type { PickerOption } from '@finnit/core/new-entry/options';
import { useLocalizer } from '@/lib/i18n/client';
import { DepositAmountField } from '../components/deposit-amount-field';
import { useLoanErrorText, type LoanSectionProps } from './loan-section-props';

/**
 * "¿A dónde fue el dinero?": deposited (into an account's balance or
 * already spent) or a purchase; for a personal loan, how it was lent.
 */
export function LoanDestinationSection({
  accountItems,
  ...props
}: LoanSectionProps & { accountItems: PickerOption[] }) {
  const { form, errors, update } = props;
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const errorText = useLoanErrorText();

  return (
    <section className="flex flex-col gap-3 rounded-card border border-outline p-4">
      <h3 className="text-sm font-bold text-on-background">
        {tf('destinationTitle')}
      </h3>
      {form.loanType === 'personal' ? (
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
      <ToggleGroup
        type="single"
        value={form.destination}
        onValueChange={(value) =>
          value && update({ destination: value as LoanForm['destination'] })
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
      {form.destination === 'deposit' ? (
        <SwitchField
          label={tf('addsToBalance')}
          hint={tf('addsToBalanceHint')}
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
          {form.loanType === 'institutional' ? (
            <DepositAmountField {...props} />
          ) : null}
          <SwitchField
            label={tf('countsAsIncome')}
            hint={tf('countsAsIncomeHint')}
            checked={form.depositCountsAsIncome}
            onCheckedChange={(depositCountsAsIncome) =>
              update({ depositCountsAsIncome })
            }
          />
        </>
      ) : null}
    </section>
  );
}
