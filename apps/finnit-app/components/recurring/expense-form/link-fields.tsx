import * as React from 'react';
import { useTranslations } from 'use-intl';

import type { ApiAccount } from '@finnit/core/finance/types';
import {
  accountOptions,
  categoryOptions,
} from '@finnit/core/new-entry/options';
import { NOTES_MAX, PATTERN_MAX } from '@finnit/core/recurring/form';
import type { ApiRecurringCategory } from '@finnit/core/recurring/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';
import { Textarea } from '@finnit/ui-native/components/ui/textarea';

import { useLocale } from '@/lib/i18n/i18n-provider';

import { NONE, type ExpenseFormSectionProps } from './types';

/** Account, category, the bank text that identifies the payment and notes. */
export function LinkFields({
  form,
  errors,
  update,
  errorText,
  accounts,
  categories,
}: ExpenseFormSectionProps & {
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
}) {
  const tf = useTranslations('recurring.form');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const accountItems = React.useMemo(
    () => [
      { value: NONE, label: tf('accountPlaceholder') },
      ...accountOptions(accounts).map(({ value, label }) => ({ value, label })),
    ],
    [accounts, tf],
  );
  const categoryItems = React.useMemo(
    () => [
      { value: NONE, label: tf('categoryPlaceholder') },
      ...categoryOptions(categories, 'expense', locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    ],
    [categories, locale, tf],
  );

  return (
    <>
      <Select
        label={tf('account')}
        options={accountItems}
        value={form.accountId || NONE}
        onValueChange={(accountId) =>
          update({ accountId: accountId === NONE ? '' : accountId })
        }
        searchable={accountItems.length > 6}
        searchPlaceholder={tf('accountSearch')}
        emptyLabel={tf('noResults')}
        closeLabel={tc('close')}
      />
      <Select
        label={tf('category')}
        options={categoryItems}
        value={form.categoryId || NONE}
        onValueChange={(categoryId) =>
          update({ categoryId: categoryId === NONE ? '' : categoryId })
        }
        searchable
        searchPlaceholder={tf('categorySearch')}
        emptyLabel={tf('noResults')}
        closeLabel={tc('close')}
      />
      <TwView className="gap-1">
        <Input
          label={tf('merchantPattern')}
          value={form.merchantPattern}
          maxLength={PATTERN_MAX}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder={tf('merchantPatternPlaceholder')}
          onChangeText={(merchantPattern) => update({ merchantPattern })}
          error={errorText(errors.merchantPattern)}
        />
        <Text className="px-1 text-xs text-on-surface-variant">
          {tf('merchantPatternHint')}
        </Text>
      </TwView>
      <Textarea
        label={tf('notes')}
        value={form.notes}
        maxLength={NOTES_MAX}
        placeholder={tf('notesPlaceholder')}
        onChangeText={(notes) => update({ notes })}
        error={errorText(errors.notes)}
      />
    </>
  );
}
