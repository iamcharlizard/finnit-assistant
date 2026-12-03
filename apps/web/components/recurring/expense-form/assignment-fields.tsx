'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { Input } from '@finnit/ui/components/ui/input';
import { Textarea } from '@finnit/ui/components/ui/textarea';

import type { ApiAccount } from '@finnit/core/finance/types';
import {
  accountOptions,
  categoryOptions,
} from '@finnit/core/new-entry/options';
import { NOTES_MAX, PATTERN_MAX } from '@finnit/core/recurring/form';
import type { ApiRecurringCategory } from '@finnit/core/recurring/types';

import type { ExpenseFieldsProps } from './field-props';

/** Its account and category, the bank text that finds it, and notes. */
export function AssignmentFields({
  form,
  errors,
  update,
  errorText,
  accounts,
  categories,
}: ExpenseFieldsProps & {
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
}) {
  const tf = useTranslations('recurring.form');
  const locale = useLocale();
  const accountItems = React.useMemo(
    () => accountOptions(accounts),
    [accounts],
  );
  const categoryItems = React.useMemo(
    () => categoryOptions(categories, 'expense', locale),
    [categories, locale],
  );
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Combobox
          label={tf('account')}
          options={accountItems}
          value={form.accountId || undefined}
          onChange={(accountId) => update({ accountId: accountId ?? '' })}
          placeholder={tf('accountPlaceholder')}
          searchPlaceholder={tf('accountSearch')}
          emptyText={tf('noResults')}
          clearable
        />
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

      <div className="flex flex-col gap-1">
        <Input
          label={tf('merchantPattern')}
          value={form.merchantPattern}
          maxLength={PATTERN_MAX}
          autoComplete="off"
          placeholder={tf('merchantPatternPlaceholder')}
          onChange={(e) => update({ merchantPattern: e.target.value })}
          error={errorText(errors.merchantPattern)}
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('merchantPatternHint')}
        </p>
      </div>

      <Textarea
        label={tf('notes')}
        placeholder={tf('notesPlaceholder')}
        value={form.notes}
        onChange={(e) => update({ notes: e.target.value })}
        rows={2}
        maxLength={NOTES_MAX}
        error={errorText(errors.notes)}
      />
    </>
  );
}
