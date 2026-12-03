'use client';

import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';

import { isFixedTerm } from '@finnit/core/debts/loan-form';
import type { PickerOption } from '@finnit/core/new-entry/options';
import type { LoanSectionProps } from './loan-section-props';

/**
 * What the money was for and, with scheduled payments, the account they
 * come from and their category.
 */
export function LoanAccountsSection({
  form,
  update,
  accountItems,
  categoryItems,
}: LoanSectionProps & {
  accountItems: PickerOption[];
  categoryItems: PickerOption[];
}) {
  const tf = useTranslations('debts.loan');
  const scheduled = isFixedTerm(form.loanType) || form.hasSchedule;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Combobox
          label={tf('purpose')}
          options={categoryItems}
          value={form.purposeCategoryId || undefined}
          onChange={(purposeCategoryId) =>
            update({ purposeCategoryId: purposeCategoryId ?? '' })
          }
          placeholder={tf('purposePlaceholder')}
          searchPlaceholder={tf('categorySearch')}
          emptyText={tf('noResults')}
          clearable
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('purposeHint')}
        </p>
      </div>

      {scheduled ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Combobox
              label={tf('paymentAccount')}
              options={accountItems}
              value={form.paymentAccountId || undefined}
              onChange={(paymentAccountId) =>
                update({ paymentAccountId: paymentAccountId ?? '' })
              }
              placeholder={tf('accountPlaceholder')}
              searchPlaceholder={tf('accountSearch')}
              emptyText={tf('noResults')}
              clearable
            />
            <p className="px-1 text-xs text-on-surface-variant">
              {tf('paymentAccountHint')}
            </p>
          </div>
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
        </div>
      ) : null}
    </>
  );
}
