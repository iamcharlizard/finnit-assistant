import * as React from 'react';
import { useTranslations } from 'use-intl';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { PaymentErrorCode, PaymentForm, PaymentFormErrors, PaymentMode } from '@finnit/core/debts/form';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** A new loan payment's amount, date, paying account and (for an expense) category. */
export function PaymentFields({
  form,
  errors,
  update,
  onAmountTyped,
  mode,
  sources,
  categories,
  today,
}: {
  form: PaymentForm;
  errors: PaymentFormErrors;
  update: (patch: Partial<PaymentForm>) => void;
  /** The user typed an amount: picking payments no longer fills it. */
  onAmountTyped: () => void;
  mode: PaymentMode;
  sources: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
}) {
  const tf = useTranslations('debts.payment');
  const { t, locale } = useLocalizer();
  const errorText = (code: PaymentErrorCode | undefined) => (code ? t(`debts.paymentValidation.${code}`) : undefined);
  const sourceItems = React.useMemo(() => accountOptions(sources).map(({ value, label }) => ({ value, label })), [sources]);
  const categoryItems = React.useMemo(
    () =>
      budgetCategoryOptions(categories, locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, locale],
  );

  return (
    <>
      <MoneyInput
        label={tf('amount')}
        value={form.amount}
        onValueChange={(value) => {
          onAmountTyped();
          update({ amount: value });
        }}
        error={errorText(errors.amount)}
      />
      <DatePicker
        label={tf('date')}
        value={form.date || undefined}
        onChange={(day) => update({ date: day ?? '' })}
        max={today}
        locale={locale}
        error={errorText(errors.date)}
        closeLabel={t('common.close')}
      />
      {sources.length > 0 ? (
        <Select
          label={tf('account')}
          title={tf('account')}
          options={sourceItems}
          value={form.accountId || null}
          onValueChange={(accountId) => update({ accountId })}
          placeholder={tf('accountPlaceholder')}
          searchable
          searchPlaceholder={tf('accountSearch')}
          emptyLabel={tf('noResults')}
          error={errorText(errors.accountId)}
          closeLabel={t('common.close')}
        />
      ) : (
        <Text accessibilityRole="alert" className="text-[13px] text-expense">
          {mode.kind === 'transfer' ? tf('noSourcesTransfer') : tf('noSources')}
        </Text>
      )}
      {mode.kind === 'expense' ? (
        <Select
          label={tf('category')}
          title={tf('category')}
          options={categoryItems}
          value={form.categoryId || null}
          onValueChange={(categoryId) => update({ categoryId })}
          placeholder={tf('categoryPlaceholder')}
          searchable
          searchPlaceholder={tf('categorySearch')}
          emptyLabel={tf('noResults')}
          closeLabel={t('common.close')}
        />
      ) : null}
    </>
  );
}
