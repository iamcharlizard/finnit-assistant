'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { DayKey } from '@finnit/core/finance/dates';
import {
  useChargeErrorText,
  type ChargeFieldProps,
} from './charge-field-props';

/** What the amount is: its concept, what it was for, how much and when. */
export function ChargeBasicsFields({
  debt,
  form,
  errors,
  update,
  categories,
  today,
}: ChargeFieldProps & { categories: BudgetCategory[]; today: DayKey }) {
  const tf = useTranslations('debts.charge');
  const locale = useLocale();
  const errorText = useChargeErrorText();
  const purchase = debt.loanType === 'purchase_financing';
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );

  return (
    <>
      <Input
        label={tf('descriptionLabel')}
        value={form.description}
        maxLength={200}
        autoComplete="off"
        placeholder={purchase ? tf('purchasePlaceholder') : tf('placeholder')}
        onChange={(e) => update({ description: e.target.value })}
      />
      <div className="flex flex-col gap-1">
        <Combobox
          label={tf('purpose')}
          options={categoryItems}
          value={form.purposeCategoryId || undefined}
          onChange={(purposeCategoryId) =>
            update({ purposeCategoryId: purposeCategoryId ?? '' })
          }
          placeholder={tf('purposePlaceholder')}
          searchPlaceholder={tf('purposeSearch')}
          emptyText={tf('noResults')}
          clearable
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('purposeHint')}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput
          label={purchase ? tf('purchaseAmount') : tf('amount')}
          value={form.principal}
          onValueChange={(value) => update({ principal: value })}
          error={errorText(errors.principal)}
        />
        <DatePicker
          label={tf('date')}
          value={form.date || undefined}
          onChange={(day) => update({ date: day ?? '' })}
          max={today}
          locale={locale}
          placeholder={tf('datePlaceholder')}
          required
          error={errorText(errors.date)}
        />
      </div>
    </>
  );
}
