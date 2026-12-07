import * as React from 'react';
import { useTranslations } from 'use-intl';

import { MEXICAN_BANKS, OTHER_BANK } from '@finnit/core/accounts/banks';
import type { AccountEditForm } from '@finnit/core/accounts/form';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

type Errors = Partial<Record<'bank' | 'last4' | 'creditLimit', string>>;

/**
 * "Datos de la cuenta" (the web's EditAccountDataSection): bank and last
 * digits of a manual account (read-only for the ones a bank connection
 * keeps) and a card's limit (the user's wins over the bank's).
 */
export function AccountDataFields({
  account,
  form,
  errors,
  onChange,
}: {
  account: AccountSummary;
  form: AccountEditForm;
  errors: Errors;
  onChange: (patch: Partial<AccountEditForm>) => void;
}) {
  const t = useTranslations();
  const tw = useTranslations('accounts.wizard');
  const editable = !account.edit.linked;
  const bankOptions = React.useMemo(
    () => [...MEXICAN_BANKS.map((bank) => ({ value: bank as string, label: bank })), { value: OTHER_BANK, label: tw('bankOther') }],
    [tw],
  );
  return (
    <TwView className="gap-3">
      <Text weight="bold" className="px-1 text-sm">
        {t('accounts.editDialog.accountData')}
      </Text>
      {editable ? (
        <>
          <Select
            label={tw('bankOptional')}
            title={tw('bank')}
            value={form.bankChoice || null}
            options={bankOptions}
            onValueChange={(bankChoice) => onChange({ bankChoice })}
            placeholder={tw('bankPlaceholder')}
            searchable
            searchPlaceholder={tw('bankSearch')}
            emptyLabel={tw('bankEmpty')}
            error={errors.bank}
            closeLabel={t('common.close')}
          />
          {form.bankChoice === OTHER_BANK ? (
            <Input
              label={tw('bankOtherLabel')}
              placeholder={tw('bankOtherPlaceholder')}
              value={form.bankOther}
              onChangeText={(bankOther) => onChange({ bankOther })}
            />
          ) : null}
          <NumberInput
            label={tw('last4')}
            placeholder={tw('last4Placeholder')}
            value={form.last4}
            maxDigits={4}
            onValueChange={(last4) => onChange({ last4 })}
            error={errors.last4}
          />
        </>
      ) : (
        <TwView className="gap-1 rounded-input bg-track p-3">
          <Text className="text-sm text-on-surface-variant">{t('accounts.editDialog.linkedNote')}</Text>
          {account.bankName ? <Text className="text-sm">{t('accounts.editDialog.readOnlyBank', { bank: account.bankName })}</Text> : null}
          {account.last4 ? <Text className="text-sm">{t('accounts.editDialog.readOnlyLast4', { last4: account.last4 })}</Text> : null}
        </TwView>
      )}
      {account.type === 'credit' ? (
        <TwView className="gap-1">
          <MoneyInput
            label={tw('creditLimit')}
            currency={account.currency}
            value={form.creditLimit}
            onValueChange={(creditLimit) => onChange({ creditLimit })}
            error={errors.creditLimit}
          />
          {editable ? null : <Text className="px-1 text-xs text-on-surface-variant">{t('accounts.editDialog.limitHint')}</Text>}
        </TwView>
      ) : null}
    </TwView>
  );
}
