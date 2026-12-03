'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { Textarea } from '@finnit/ui/components/ui/textarea';

import { AmountField } from '@/components/new-entry/amount-field';
import { todayKey } from '@finnit/core/finance/dates';
import {
  DESCRIPTION_MAX,
  MERCHANT_MAX,
  NOTES_MAX,
  type DetailForm,
  type DetailFormErrors,
} from '@finnit/core/transaction-detail/form';
import type { EditRules } from '@finnit/core/transaction-detail/view';
import { useLocalizer } from '@/lib/i18n/client';

/** The movement's own data (made by hand) and its notes. */
export function OwnDataFields({
  form,
  rules,
  errors,
  currency,
  update,
}: {
  form: DetailForm;
  rules: EditRules;
  errors: DetailFormErrors;
  /** The amount is typed in the account's currency. */
  currency: string;
  update: (patch: Partial<DetailForm>) => void;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('transaction.form');
  const locale = useLocale();
  return (
    <>
      {rules.amount ? (
        <AmountField
          value={form.amount}
          onChange={(amount) => update({ amount })}
          currency={currency}
          error={
            errors.amount
              ? t(`transaction.validation.${errors.amount}`)
              : undefined
          }
        />
      ) : null}
      {rules.date ? (
        <DatePicker
          label={tf('date')}
          value={form.date || undefined}
          onChange={(date) => update({ date: date ?? '' })}
          max={todayKey()}
          locale={locale}
          placeholder={tf('datePlaceholder')}
          required
          error={
            errors.date ? t(`transaction.validation.${errors.date}`) : undefined
          }
        />
      ) : null}
      {rules.merchant ? (
        <Input
          label={tf('merchant')}
          value={form.merchantName}
          maxLength={MERCHANT_MAX}
          autoComplete="off"
          placeholder={tf('merchantPlaceholder')}
          onChange={(e) => update({ merchantName: e.target.value })}
        />
      ) : null}
      {rules.description ? (
        <Input
          label={tf('description')}
          value={form.description}
          maxLength={DESCRIPTION_MAX}
          autoComplete="off"
          placeholder={tf('descriptionPlaceholder')}
          onChange={(e) => update({ description: e.target.value })}
        />
      ) : null}
      {rules.notes ? (
        <Textarea
          label={tf('notes')}
          value={form.notes}
          maxLength={NOTES_MAX}
          rows={3}
          placeholder={tf('notesPlaceholder')}
          onChange={(e) => update({ notes: e.target.value })}
        />
      ) : null}
    </>
  );
}
