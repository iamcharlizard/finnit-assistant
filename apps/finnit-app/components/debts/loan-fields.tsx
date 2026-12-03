import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  DESCRIPTION_MAX,
  depositMismatch,
  hasDescription,
  isFixedTerm,
  startsEmpty,
  type LoanErrorCode,
  type LoanForm,
  type LoanFormErrors,
} from '@finnit/core/debts/loan-form';
import { NAME_MAX } from '@finnit/core/debts/form';
import { loanAccounts } from '@finnit/core/debts/detail-view';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { ContactSelect } from './contact-select';
import { LoanDestinationSection } from './loan-fields/loan-destination-section';
import { LoanPaidSection } from './loan-fields/loan-paid-section';
import { LoanTermsSection } from './loan-fields/loan-terms-section';

/**
 * The loan part of "Nueva deuda" (the web's loan fields): lender, amount,
 * date, how it is paid, payments already made, where the money went and
 * the account that pays it. Fees per payment, an edited deposit amount,
 * what the money was for and the payment category stay web-only.
 */
export function LoanFields({
  form,
  errors,
  update,
  accounts,
  today,
  afterLender,
}: {
  form: LoanForm;
  errors: LoanFormErrors;
  update: (patch: Partial<LoanForm>) => void;
  accounts: ApiAccount[];
  today: DayKey;
  /** Right under the lender (e.g. "Ya tienes «Kuesi» con Kueski"). */
  afterLender?: React.ReactNode;
}) {
  const l = useLocalizer();
  const { t, locale } = l;
  const tf = useTranslations('debts.loan');
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const accountItems = React.useMemo(
    () =>
      accountOptions(loanAccounts(accounts)).map(({ value, label }) => ({
        value,
        label,
      })),
    [accounts],
  );
  const errorText = (code: LoanErrorCode | undefined) =>
    code ? t(`debts.loanValidation.${code}`) : undefined;
  const fixed = isFixedTerm(form.loanType);
  const scheduled = fixed || form.hasSchedule;
  const mismatch = depositMismatch(form);

  const section = { form, errors, update, errorText };

  return (
    <TwView className="gap-4">
      <Input
        label={tf('name')}
        value={form.name}
        maxLength={NAME_MAX}
        placeholder={tf(`namePlaceholder.${form.loanType}`)}
        onChangeText={(name) => update({ name })}
        error={errorText(errors.name)}
      />
      {form.loanType === 'personal' ? (
        <ContactSelect
          label={tf('lender.personal')}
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
          label={tf(`lender.${form.loanType}`)}
          value={form.lenderName}
          maxLength={NAME_MAX}
          onChangeText={(lenderName) =>
            update({ lenderName, lenderContactId: '' })
          }
        />
      )}
      {afterLender}
      {hasDescription(form.loanType) ? (
        <Input
          label={tf(`description.${form.loanType}`)}
          value={form.description}
          maxLength={DESCRIPTION_MAX}
          placeholder={tf(`descriptionPlaceholder.${form.loanType}`)}
          onChangeText={(description) => update({ description })}
        />
      ) : null}
      <TwView className="gap-1">
        <MoneyInput
          label={tf(`principal.${form.loanType}`)}
          value={form.principal}
          onValueChange={(principal) => update({ principal })}
          error={errorText(errors.principal)}
        />
        {form.loanType === 'personal' ? (
          <Text className="px-1 text-xs text-on-surface-variant">
            {tf('principalPersonalHint')}
          </Text>
        ) : null}
      </TwView>
      <DatePicker
        label={tf(`startDate.${form.loanType}`)}
        value={form.startDate || undefined}
        onChange={(day) => update({ startDate: day ?? '' })}
        max={today}
        locale={locale}
        clearable
        clearLabel={tf('clearDate')}
        error={errorText(errors.startDate)}
        closeLabel={t('common.close')}
      />
      {form.loanType === 'institutional' ? (
        <TwView className="gap-1">
          <MoneyInput
            label={tf('openingFee')}
            value={form.openingFee}
            onValueChange={(openingFee) => update({ openingFee })}
            error={
              mismatch
                ? t('debts.loanValidation.depositMismatch', {
                    expected: money(mismatch.expected),
                    typed: money(mismatch.typed),
                  })
                : errorText(errors.openingFee)
            }
          />
          <Text className="px-1 text-xs text-on-surface-variant">
            {tf('openingFeeHint')}
          </Text>
        </TwView>
      ) : null}

      <LoanTermsSection {...section} />
      <LoanPaidSection {...section} accountItems={accountItems} today={today} />
      {startsEmpty(form) ? null : <LoanDestinationSection {...section} accountItems={accountItems} />}

      {scheduled ? (
        <TwView className="gap-1">
          <Select
            label={tf('paymentAccount')}
            options={accountItems}
            value={form.paymentAccountId || null}
            onValueChange={(paymentAccountId) => update({ paymentAccountId })}
            placeholder={tf('accountPlaceholder')}
            closeLabel={t('common.close')}
          />
          <Text className="px-1 text-xs text-on-surface-variant">
            {tf('paymentAccountHint')}
          </Text>
        </TwView>
      ) : null}
    </TwView>
  );
}
