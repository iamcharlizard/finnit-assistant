import * as React from 'react';
import { useTranslations } from 'use-intl';

import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { accountOptionLabel, accountOptions } from '@finnit/core/new-entry/options';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

/**
 * The account a manual expense or income was recorded in, to move it to
 * another; says where it goes (and its currency, when it changes).
 */
export function EditAccountField({
  accounts,
  initialId,
  value,
  currency,
  onChange,
}: {
  accounts: EntryAccount[];
  /** The account it is in now. */
  initialId: string;
  value: string;
  /** The movement's currency. */
  currency: string;
  onChange: (accountId: string) => void;
}) {
  const t = useTranslations('transaction');
  const tc = useTranslations('common');
  const choices = React.useMemo(() => accountOptions(accounts), [accounts]);
  if (choices.length <= 1) return null;
  const from = accounts.find((a) => a.id === initialId);
  const to = accounts.find((a) => a.id === value);
  const moved = value !== initialId && to ? to : null;
  return (
    <TwView className="gap-2">
      <Select
        label={t('form.account')}
        value={value || null}
        options={choices}
        onValueChange={onChange}
        searchable={choices.length > 6}
        searchPlaceholder={t('form.accountSearch')}
        emptyLabel={t('form.noResults')}
        closeLabel={tc('close')}
      />
      {moved ? (
        <Text className="px-1 text-xs text-on-surface-variant">
          {t('form.accountHint', {
            from: from ? accountOptionLabel(from) : '',
            to: accountOptionLabel(moved),
          })}
          {moved.currency !== currency
            ? ` ${t('form.accountCurrency', { account: accountOptionLabel(moved), currency: moved.currency })}`
            : ''}
        </Text>
      ) : null}
    </TwView>
  );
}
