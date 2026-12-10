'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { Label } from '@finnit/ui/components/ui/label';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import {
  INSTALLMENT_MONTHS,
  cardScheduleRows,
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
import { useLocalizer } from '@/lib/i18n/client';
import { CardBalanceQuestion } from '../components/card-balance-question';
import { CardInstallmentInterest } from '../components/card-installment-interest';
import { CardInstallmentSchedule } from '../components/card-installment-schedule';

const OTHER = 'other';

/**
 * A purchase on a credit card in monthly installments: the card, what was
 * bought and for how much, the months, with or without interest (given as
 * in loans), the purchase date and the installments the card already
 * billed (worked out from its cut-offs, editable). Made from the bank's
 * credit that returned the purchase (paso a meses), it says so.
 */
export function CardInstallmentFields({
  form,
  errors,
  update,
  updateRow,
  accounts,
  today,
  askBalance = false,
  balanceMissing = false,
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
  balanceMissing?: boolean;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.cardInstallments');
  const locale = useLocale();
  const cards = React.useMemo(() => installmentCards(accounts), [accounts]);
  const cardItems = React.useMemo(() => accountOptions(cards), [cards]);
  const card = cards.find((a) => a.id === form.accountId);
  const currency = card?.currency ?? DEFAULT_CURRENCY;
  const errorText = (code: CardInstallmentErrorCode | undefined) =>
    code ? t(`debts.cardInstallmentValidation.${code}`) : undefined;

  const preset = INSTALLMENT_MONTHS.map(String).includes(form.months)
    ? form.months
    : '';
  // "Otro" stays picked while the user types a number of their own.
  const [customMonths, setCustomMonths] = React.useState(
    Boolean(form.months) && !preset,
  );
  const monthsChoice = customMonths ? OTHER : preset;
  const rows = cardScheduleRows(form, accounts);
  const [page, setPage] = React.useState(0);

  if (cards.length === 0) {
    return (
      <p className="rounded-input bg-track/60 p-3 text-sm text-on-background">
        {tf('noCards')}
      </p>
    );
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <Combobox
          label={tf('card')}
          options={cardItems}
          value={form.accountId || undefined}
          onChange={(accountId) => update({ accountId: accountId ?? '' })}
          placeholder={tf('cardPlaceholder')}
          searchPlaceholder={t('debts.loan.accountSearch')}
          emptyText={t('debts.loan.noResults')}
          error={errorText(errors.accountId)}
          disabled={Boolean(form.purchaseTransactionId)}
        />
        <p className="px-1 text-xs text-on-surface-variant">{tf('cardHint')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={tf('name')}
          value={form.name}
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder={tf('namePlaceholder')}
          onChange={(e) => update({ name: e.target.value })}
          error={errorText(errors.name)}
        />
        <DatePicker
          label={tf('purchaseDate')}
          value={form.purchaseDate || undefined}
          onChange={(day) => update({ purchaseDate: day ?? '' })}
          max={today}
          locale={locale}
          placeholder={t('debts.loan.datePlaceholder')}
          error={errorText(errors.purchaseDate)}
        />
      </div>

      <MoneyInput
        label={tf('principal')}
        value={form.principal}
        currency={currency}
        onValueChange={(value) => update({ principal: value })}
        error={errorText(errors.principal)}
      />

      <fieldset className="flex flex-col gap-2">
        <Label className="px-1">{tf('months')}</Label>
        <ToggleGroup
          type="single"
          value={monthsChoice}
          onValueChange={(value) => {
            if (!value) return;
            if (value === OTHER) {
              setCustomMonths(true);
              return;
            }
            setCustomMonths(false);
            update({ months: value });
          }}
          className="flex-wrap"
        >
          {INSTALLMENT_MONTHS.map((count) => (
            <ToggleGroupItem key={count} value={String(count)}>
              {tf('monthsOption', { count })}
            </ToggleGroupItem>
          ))}
          <ToggleGroupItem value={OTHER}>{tf('monthsOther')}</ToggleGroupItem>
        </ToggleGroup>
        {customMonths ? (
          <NumberInput
            maxDigits={2}
            label={tf('months')}
            placeholder={tf('monthsPlaceholder')}
            value={form.months}
            onValueChange={(value) => update({ months: value })}
            error={errorText(errors.months)}
          />
        ) : errors.months ? (
          <p role="alert" className="px-1 text-[13px] text-expense">
            {errorText(errors.months)}
          </p>
        ) : null}
      </fieldset>

      <CardInstallmentInterest
        form={form}
        errors={errors}
        update={update}
        accounts={accounts}
        card={card}
        currency={currency}
      />

      {rows ? (
        <CardInstallmentSchedule
          form={form}
          errors={errors}
          update={update}
          updateRow={updateRow}
          rows={rows}
          page={page}
          onPage={setPage}
          card={card}
          currency={currency}
        />
      ) : null}

      <div className="flex flex-col gap-1">
        <NumberInput
          maxDigits={2}
          label={tf('installmentsPaid')}
          placeholder="0"
          value={form.installmentsPaid}
          onValueChange={(value) => update({ installmentsPaid: value })}
          error={errorText(errors.installmentsPaid)}
        />
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('installmentsPaidHint')}
        </p>
      </div>

      {askBalance ? (
        <CardBalanceQuestion
          value={form.cardBalance ?? null}
          onChange={(cardBalance) => update({ cardBalance })}
          missing={balanceMissing}
        />
      ) : null}

      {form.reversalTransactionId ? (
        <p className="rounded-input bg-track/60 p-3 text-xs text-on-background">
          {t('debts.detail.cardPurchase.reversed')}
        </p>
      ) : form.purchaseTransactionId ? (
        <p className="rounded-input bg-track/60 p-3 text-xs text-on-background">
          {tf('purchaseLinked')}
        </p>
      ) : null}
    </>
  );
}
