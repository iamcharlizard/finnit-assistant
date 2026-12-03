'use client';

import { useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';

import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import {
  accountOptionLabel,
  type PickerOption,
} from '@finnit/core/new-entry/options';

/** "Cuenta": a movement recorded by hand in the wrong account moves. */
export function AccountSection({
  options,
  value,
  onChange,
  from,
  moved,
  currency,
}: {
  options: PickerOption[];
  value: string;
  onChange: (accountId: string | undefined) => void;
  /** The account it is in now. */
  from: EntryAccount | undefined;
  /** The account picked, when it isn't the one it is in. */
  moved: EntryAccount | null;
  /** The movement's currency. */
  currency: string;
}) {
  const tf = useTranslations('transaction.form');
  return (
    <div className="flex flex-col gap-2">
      <Combobox
        label={tf('account')}
        options={options}
        value={value || undefined}
        onChange={onChange}
        searchPlaceholder={tf('accountSearch')}
        emptyText={tf('noResults')}
      />
      {moved ? (
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('accountHint', {
            from: from ? accountOptionLabel(from) : '',
            to: accountOptionLabel(moved),
          })}
          {moved.currency !== currency
            ? ` ${tf('accountCurrency', { account: accountOptionLabel(moved), currency: moved.currency })}`
            : ''}
        </p>
      ) : null}
    </div>
  );
}
