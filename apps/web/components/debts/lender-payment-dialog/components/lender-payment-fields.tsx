'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { PaymentErrorCode } from '@finnit/core/debts/form';
import type { DayKey } from '@finnit/core/finance/dates';
import { accountOptions } from '@finnit/core/new-entry/options';
import { useLocalizer } from '@/lib/i18n/client';
import type { LenderPaymentState } from '../use-lender-payment';

/**
 * The expense that records the payment: amount and date, then `children`
 * (what the amount covers), then the account and category. With an
 * expense already recorded ("Ligar gasto") only what it is, read-only.
 */
export function LenderPaymentFields({
  state,
  categories,
  today,
  children,
  accountName,
}: {
  state: LenderPaymentState;
  categories: BudgetCategory[];
  today: DayKey;
  children?: React.ReactNode;
  /** The movement's account, shown read-only with an existing expense. */
  accountName?: string;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.payment');
  const tp = useTranslations('debts.lenderPayment');
  const locale = useLocale();
  const { sources, form, errors, update } = state;
  const sourceItems = React.useMemo(() => accountOptions(sources), [sources]);
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );
  const errorText = (code: PaymentErrorCode | undefined) =>
    code ? t(`debts.paymentValidation.${code}`) : undefined;

  if (state.existing) {
    return (
      <>
        <div className="flex flex-col gap-1 rounded-input bg-track/60 p-3 text-sm">
          <p className="font-medium text-on-background tabular-nums">
            {state.existing.label}
          </p>
          {accountName ? (
            <p className="text-on-surface-variant">{accountName}</p>
          ) : null}
          <p className="text-xs text-on-surface-variant">
            {state.existing.hint}
          </p>
        </div>
        {children}
      </>
    );
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyInput
          label={tp('amount')}
          value={form.amount}
          onValueChange={state.typeAmount}
          error={errorText(errors.amount)}
        />
        <DatePicker
          label={tp('date')}
          value={form.date || undefined}
          onChange={(day) => update({ date: day ?? '' })}
          max={today}
          locale={locale}
          placeholder={tf('datePlaceholder')}
          required
          error={errorText(errors.date)}
        />
      </div>
      {children}
      {sources.length > 0 ? (
        <Combobox
          label={tp('account')}
          options={sourceItems}
          value={form.accountId || undefined}
          onChange={(accountId) => update({ accountId: accountId ?? '' })}
          placeholder={tf('accountPlaceholder')}
          searchPlaceholder={tf('accountSearch')}
          emptyText={tf('noResults')}
          error={errorText(errors.accountId)}
        />
      ) : (
        <p role="alert" className="text-[13px] text-expense">
          {tf('noSources')}
        </p>
      )}
      <Combobox
        label={tp('category')}
        options={categoryItems}
        value={form.categoryId || undefined}
        onChange={(categoryId) => update({ categoryId: categoryId ?? '' })}
        placeholder={tf('categoryPlaceholder')}
        searchPlaceholder={tf('categorySearch')}
        emptyText={tf('noResults')}
        clearable
      />
    </>
  );
}
