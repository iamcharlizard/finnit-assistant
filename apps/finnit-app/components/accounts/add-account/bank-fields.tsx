import * as React from 'react';
import { useTranslations } from 'use-intl';

import { MEXICAN_BANKS, OTHER_BANK } from '@finnit/core/accounts/banks';
import { Input } from '@finnit/ui-native/components/ui/input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';

import type { AccountFieldsProps } from './types';

/** The bank (from the list or typed) and the card's last digits of a manual account. */
export function BankFields({ form, errors, update, err }: AccountFieldsProps) {
  const t = useTranslations();
  const tw = useTranslations('accounts.wizard');
  const type = form.type ?? 'debit';
  const bankOptions = React.useMemo(
    () => [
      ...MEXICAN_BANKS.map((bank) => ({ value: bank as string, label: bank })),
      { value: OTHER_BANK, label: tw('bankOther') },
    ],
    [tw],
  );
  return (
    <>
      <Select
        label={type === 'savings' ? tw('bankOptional') : tw('bank')}
        title={tw('bank')}
        value={form.bankChoice || null}
        options={bankOptions}
        onValueChange={(bankChoice) => update({ bankChoice })}
        placeholder={tw('bankPlaceholder')}
        searchable
        searchPlaceholder={tw('bankSearch')}
        emptyLabel={tw('bankEmpty')}
        error={err(errors.bank)}
        closeLabel={t('common.close')}
      />
      {form.bankChoice === OTHER_BANK ? (
        <Input
          label={tw('bankOtherLabel')}
          placeholder={tw('bankOtherPlaceholder')}
          value={form.bankOther}
          onChangeText={(bankOther) => update({ bankOther })}
        />
      ) : null}
      <NumberInput
        label={tw('last4')}
        placeholder={tw('last4Placeholder')}
        value={form.last4}
        maxDigits={4}
        onValueChange={(last4) => update({ last4 })}
        error={err(errors.last4)}
      />
    </>
  );
}
