'use client';

import { useTranslations } from 'next-intl';

import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';

import type { AccountEditForm } from '@finnit/core/accounts/form';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { BankField } from './bank-field';

/**
 * "Datos de la cuenta" in the edit dialog: bank, last digits and a card's
 * limit for manual accounts; read-only for the ones a bank connection keeps.
 */
export function EditAccountDataSection({
  account,
  form,
  editable,
  isCredit,
  errors,
  onChange,
}: {
  account: AccountSummary;
  form: AccountEditForm;
  /** Manual accounts only. */
  editable: boolean;
  isCredit: boolean;
  errors: { bank?: string; last4?: string; creditLimit?: string };
  onChange: (patch: Partial<AccountEditForm>) => void;
}) {
  const t = useTranslations();
  const tw = useTranslations('accounts.wizard');
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-on-background">
        {t('accounts.editDialog.accountData')}
      </h3>
      {editable ? (
        <>
          <BankField
            choice={form.bankChoice}
            other={form.bankOther}
            optional
            onChange={({ choice, other }) =>
              onChange({ bankChoice: choice, bankOther: other })
            }
            error={errors.bank}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberInput
              label={tw('last4')}
              maxDigits={4}
              value={form.last4}
              placeholder={tw('last4Placeholder')}
              onValueChange={(value) => onChange({ last4: value })}
              error={errors.last4}
            />
            {isCredit ? (
              <MoneyInput
                label={tw('creditLimit')}
                currency={account.currency}
                value={form.creditLimit}
                onValueChange={(value) => onChange({ creditLimit: value })}
                error={errors.creditLimit}
              />
            ) : null}
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1 rounded-input bg-track p-3 text-sm text-on-surface-variant">
          <p>{t('accounts.editDialog.linkedNote')}</p>
          {account.bankName ? (
            <p className="text-on-background">
              {t('accounts.editDialog.readOnlyBank', {
                bank: account.bankName,
              })}
            </p>
          ) : null}
          {account.last4 ? (
            <p className="text-on-background">
              {t('accounts.editDialog.readOnlyLast4', {
                last4: account.last4,
              })}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
