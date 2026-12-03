'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import { ContactCombobox } from '@/components/contacts/contact-combobox';
import { LendingMethodField } from '@/components/debts/lending-method-field';
import { SwitchField } from '@/components/finance/switch-field';
import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import { DESCRIPTION_MAX, hasDescription } from '@finnit/core/debts/loan-form';
import {
  loanEditFields,
  type LoanEditErrorCode,
  type LoanEditErrors,
  type LoanEditForm,
} from '@finnit/core/debts/loan-edit';
import type { ApiDebtDetail } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * The loan's editable fields: those its kind allows (purchase financing
 * and personal loans keep amounts per purchase), and whether the deposit
 * still adds to an account's balance.
 */
export function LoanDetailsFields({
  debt,
  form,
  errors,
  update,
  categories,
  today,
}: {
  debt: ApiDebtDetail;
  form: LoanEditForm;
  errors: LoanEditErrors;
  update: (patch: Partial<LoanEditForm>) => void;
  categories: BudgetCategory[];
  today: DayKey;
}) {
  const { t, locale } = useLocalizer();
  const td = useTranslations('debts.detail');
  const fields = loanEditFields(debt);
  const categoryItems = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );
  const errorText = (code: LoanEditErrorCode | undefined) =>
    code ? t(`debts.loanEditValidation.${code}`) : undefined;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={td('facts.name')}
          value={form.name}
          maxLength={100}
          autoComplete="off"
          onChange={(e) => update({ name: e.target.value })}
          error={errorText(errors.name)}
        />
        {fields.terms && hasDescription(debt.loanType) ? (
          <Input
            label={t(`debts.loan.description.${debt.loanType}`)}
            value={form.description}
            maxLength={DESCRIPTION_MAX}
            autoComplete="off"
            onChange={(e) => update({ description: e.target.value })}
          />
        ) : null}
        {debt.loanType === 'personal' ? (
          <ContactCombobox
            label={td('facts.lenderPerson')}
            value={form.lenderContactId}
            name={form.lenderName}
            onChange={(contact) =>
              update({
                lenderContactId: contact?.id ?? '',
                lenderName: contact?.name ?? '',
              })
            }
          />
        ) : (
          <Input
            label={td('facts.lender')}
            value={form.lenderName}
            maxLength={120}
            autoComplete="off"
            onChange={(e) => update({ lenderName: e.target.value })}
          />
        )}
        {/* Purchase financing and personal loans: amounts are per purchase. */}
        {fields.terms ? (
          <MoneyInput
            label={td('facts.principal')}
            value={form.principal}
            onValueChange={(principal) => update({ principal })}
            error={errorText(errors.principal)}
          />
        ) : null}
        {fields.installments ? (
          <NumberInput
            label={td('facts.installments')}
            maxDigits={4}
            value={form.installments}
            onValueChange={(installments) => update({ installments })}
            error={errorText(errors.installments)}
          />
        ) : null}
        {fields.terms ? (
          <DatePicker
            label={td('startDateOptional')}
            value={form.startDate || undefined}
            onChange={(startDate) => update({ startDate: startDate ?? '' })}
            max={today}
            locale={locale}
            placeholder={td('datePlaceholder')}
            clearable
            clearLabel={td('clearDate')}
            error={errorText(errors.startDate)}
          />
        ) : null}
        {fields.terms && debt.loanType === 'personal' ? (
          <LendingMethodField
            value={form.lendingMethod}
            onChange={(lendingMethod) => update({ lendingMethod })}
          />
        ) : null}
        {fields.openingFee ? (
          <MoneyInput
            label={td('facts.openingFee')}
            value={form.openingFee}
            onValueChange={(openingFee) => update({ openingFee })}
            error={errorText(errors.openingFee)}
          />
        ) : null}
        {fields.periodicFee ? (
          <MoneyInput
            label={td('facts.periodicFee')}
            value={form.periodicFee}
            onValueChange={(periodicFee) => update({ periodicFee })}
            error={errorText(errors.periodicFee)}
          />
        ) : null}
        {fields.terms ? (
          <Combobox
            label={td('facts.purpose')}
            options={categoryItems}
            value={form.purposeCategoryId || undefined}
            onChange={(purposeCategoryId) =>
              update({ purposeCategoryId: purposeCategoryId ?? '' })
            }
            placeholder={td('purposePlaceholder')}
            searchPlaceholder={td('purposeSearch')}
            emptyText={td('noResults')}
            clearable
          />
        ) : null}
      </div>
      {fields.terms &&
      debt.destination === 'deposit' &&
      debt.depositAddsToBalance ? (
        <SwitchField
          label={t('debts.loan.addsToBalance')}
          hint={t('debts.detail.removeDepositHint')}
          checked={form.depositAddsToBalance}
          onCheckedChange={(depositAddsToBalance) =>
            update({ depositAddsToBalance })
          }
        />
      ) : null}
      {fields.terms ? (
        <p className="px-1 text-xs text-on-surface-variant">{td('editHint')}</p>
      ) : null}
    </>
  );
}
