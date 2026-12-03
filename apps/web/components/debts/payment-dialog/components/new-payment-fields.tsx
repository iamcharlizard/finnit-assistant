'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightLeft, Receipt } from 'lucide-react';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import { PaymentAllocation } from '@/components/debts/payment-allocation';
import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { PendingPayment } from '@finnit/core/debts/allocation';
import type { PaymentErrorCode } from '@finnit/core/debts/form';
import { accountLabel } from '@finnit/core/finance/accounts';
import type { DayKey } from '@finnit/core/finance/dates';
import { accountOptions } from '@finnit/core/new-entry/options';
import { useLocalizer } from '@/lib/i18n/client';
import type { PaymentFormState } from '../use-payment-form';

/**
 * A new payment: how the money moves, the pending payments it covers (when
 * it splits), amount, date, the account it leaves and, for an expense, its
 * category.
 */
export function NewPaymentFields({
  state,
  pending,
  categories,
  today,
}: {
  state: PaymentFormState;
  pending?: PendingPayment[];
  categories: BudgetCategory[];
  today: DayKey;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.payment');
  const locale = useLocale();
  const { mode, sources, form, errors, update } = state;
  const sourceItems = React.useMemo(() => accountOptions(sources), [sources]);
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );
  const errorText = (code: PaymentErrorCode | undefined) =>
    code ? t(`debts.paymentValidation.${code}`) : undefined;

  return (
    <>
      <p className="flex items-start gap-2 rounded-input bg-track/60 p-3 text-xs text-on-background">
        {mode.kind === 'transfer' ? (
          <ArrowRightLeft aria-hidden className="size-4 shrink-0" />
        ) : (
          <Receipt aria-hidden className="size-4 shrink-0" />
        )}
        {mode.kind === 'transfer'
          ? tf('transferNote', { card: accountLabel(mode.card) })
          : tf('expenseNote')}
      </p>

      {state.allocating && pending!.length > 0 ? (
        <PaymentAllocation
          pending={pending!}
          chosen={state.chosen}
          onChosenChange={state.choose}
          surplus={state.surplus}
          onSurplusChange={state.setSurplus}
          preview={state.preview}
          money={state.money}
        />
      ) : null}
      <MoneyInput
        label={tf('amount')}
        value={form.amount}
        onValueChange={state.typeAmount}
        error={errorText(errors.amount)}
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
      {sources.length > 0 ? (
        <Combobox
          label={tf('account')}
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
          {mode.kind === 'transfer' ? tf('noSourcesTransfer') : tf('noSources')}
        </p>
      )}
      {mode.kind === 'expense' ? (
        <Combobox
          label={tf('category')}
          options={categoryItems}
          value={form.categoryId || undefined}
          onChange={(categoryId) => update({ categoryId: categoryId ?? '' })}
          placeholder={tf('categoryPlaceholder')}
          searchPlaceholder={tf('categorySearch')}
          emptyText={tf('noResults')}
          clearable
        />
      ) : null}
    </>
  );
}
