import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  cardScheduleRows,
  cardTermsOf,
  installmentCards,
  type CardInstallmentErrorCode,
  type CardInstallmentErrors,
  type CardInstallmentForm,
  type ScheduleRow,
} from '@finnit/core/debts/card-installments';
import { NAME_MAX } from '@finnit/core/debts/form';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions } from '@finnit/core/new-entry/options';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { CardBalanceQuestion } from './card-installments/card-balance-question';
import { CardInterestSection } from './card-installments/interest-section';
import { MonthsField } from './card-installments/months-field';
import { CardScheduleSection } from './card-installments/schedule-section';

/**
 * The web's CardInstallmentFields: a purchase on a credit card in monthly
 * installments (card, item, total, months, interest, purchase date and
 * the installments already billed, worked out from the card's cut-offs).
 */
export function CardInstallmentFields({
  form,
  errors,
  update,
  updateRow,
  accounts,
  today,
  askBalance = false,
  balanceError,
}: {
  form: CardInstallmentForm;
  errors: CardInstallmentErrors;
  update: (patch: Partial<CardInstallmentForm>) => void;
  /** One installment changed (a new day moves the next ones too). */
  updateRow: (index: number, patch: Partial<ScheduleRow>) => void;
  accounts: ApiAccount[];
  today: DayKey;
  /** A manual card's running purchase: ask whether what's left is in its balance (`askCardBalance`). */
  askBalance?: boolean;
  balanceError?: string;
}) {
  const l = useLocalizer();
  const { t, locale } = l;
  const tf = useTranslations('debts.cardInstallments');
  const cards = React.useMemo(() => installmentCards(accounts), [accounts]);
  const cardItems = React.useMemo(
    () => accountOptions(cards).map(({ value, label }) => ({ value, label })),
    [cards],
  );
  const card = cards.find((a) => a.id === form.accountId);
  const currency = card?.currency ?? DEFAULT_CURRENCY;
  const errorText = (code: CardInstallmentErrorCode | undefined) =>
    code ? t(`debts.cardInstallmentValidation.${code}`) : undefined;
  const rows = cardScheduleRows(form, accounts);
  const terms = cardTermsOf(card);
  const section = { form, errors, update, errorText, currency };

  if (cards.length === 0) {
    return (
      <Text className="rounded-2xl bg-track p-3 text-sm">{tf('noCards')}</Text>
    );
  }

  return (
    <TwView className="gap-4">
      <TwView className="gap-1">
        <Select
          label={tf('card')}
          options={cardItems}
          value={form.accountId || null}
          onValueChange={(accountId) => update({ accountId })}
          placeholder={tf('cardPlaceholder')}
          error={errorText(errors.accountId)}
          closeLabel={t('common.close')}
          disabled={Boolean(form.purchaseTransactionId || form.reversalTransactionId)}
        />
        <Text className="px-1 text-xs text-on-surface-variant">
          {tf('cardHint')}
        </Text>
      </TwView>

      <Input
        label={tf('name')}
        value={form.name}
        maxLength={NAME_MAX}
        placeholder={tf('namePlaceholder')}
        onChangeText={(name) => update({ name })}
        error={errorText(errors.name)}
      />

      <DatePicker
        label={tf('purchaseDate')}
        value={form.purchaseDate || undefined}
        onChange={(day) => update({ purchaseDate: day ?? '' })}
        max={today}
        locale={locale}
        error={errorText(errors.purchaseDate)}
        closeLabel={t('common.close')}
      />

      <MoneyInput
        label={tf('principal')}
        value={form.principal}
        currency={currency}
        onValueChange={(principal) => update({ principal })}
        error={errorText(errors.principal)}
      />

      <MonthsField {...section} />
      <CardInterestSection {...section} accounts={accounts} hasTerms={Boolean(terms)} />
      {rows ? <CardScheduleSection {...section} rows={rows} terms={terms} updateRow={updateRow} /> : null}

      <TwView className="gap-1">
        <NumberInput
          maxDigits={2}
          label={tf('installmentsPaid')}
          placeholder="0"
          value={form.installmentsPaid}
          onValueChange={(installmentsPaid) => update({ installmentsPaid })}
          error={errorText(errors.installmentsPaid)}
        />
        <Text className="px-1 text-xs text-on-surface-variant">
          {tf('installmentsPaidHint')}
        </Text>
      </TwView>

      {askBalance ? (
        <CardBalanceQuestion
          value={form.cardBalance ?? null}
          onChange={(cardBalance) => update({ cardBalance })}
          error={balanceError}
        />
      ) : null}

      {form.purchaseTransactionId ? (
        <Text className="rounded-2xl bg-track p-3 text-xs">
          {tf('purchaseLinked')}
        </Text>
      ) : null}
      {form.reversalTransactionId ? (
        <Text className="rounded-2xl bg-track p-3 text-xs">
          {t('debts.detail.cardPurchase.reversed')}
        </Text>
      ) : null}
    </TwView>
  );
}
