'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import { DatePicker } from '@finnit/ui/components/ui/date-picker';
import { Input } from '@finnit/ui/components/ui/input';
import { Textarea } from '@finnit/ui/components/ui/textarea';

import { todayKey } from '@finnit/core/finance/dates';
import {
  applyEntrySuggestion,
  suggestedMarks,
  touchEntryField,
} from '@finnit/core/new-entry/entry-suggestion';
import {
  currencyOf,
  type EntryDraft,
  type EntryErrors,
} from '@finnit/core/new-entry/form';
import type {
  EntryAccount,
  EntryCategory,
} from '@finnit/core/new-entry/graphql';
import {
  accountOptions,
  categoryOptions,
} from '@finnit/core/new-entry/options';
import type { CheckField } from '@finnit/core/receipts/prefill';
import type { PayableOption } from '@finnit/core/recurring/pay';
import { AmountField } from '../amount-field';
import { PaysBand, PaysField } from '../pays-field';
import { AttachmentField } from './fields/attachment-field';
import { PaymentSuggestion } from './fields/payment-suggestion';
import { SuggestedHint } from './fields/suggested-hint';
import { useEntrySuggestion } from './use-entry-suggestion';

/** Fields to double-check after a receipt was read (amber outline). */
const CHECK_CLASS =
  'border-amber-500 ring-[3px] ring-amber-500/25 dark:border-amber-400';

/**
 * Gasto or ingreso: amount, then the name, from which the category, the
 * account and the payment it pays are suggested (`suggestEntryFields`);
 * then date, note, receipt and "Avanzado" ("Es el pago de…").
 */
export function EntryForm({
  draft,
  onChange,
  accounts,
  categories,
  errors,
  file,
  onFileChange,
  busy,
  busyLabel,
  submitError,
  onSubmit,
  receiptSlot,
  check = [],
  showAttachment = true,
  payable = [],
  paysLocked = false,
}: {
  /** The payments an expense can pay ("Avanzado" → "Es el pago de…"). */
  payable?: PayableOption[];
  /** Opened from a payment: what it pays is fixed. */
  paysLocked?: boolean;
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  accounts: EntryAccount[];
  categories: EntryCategory[];
  errors: EntryErrors;
  file: File | null;
  onFileChange: (file: File | null) => void;
  busy: boolean;
  busyLabel: string;
  submitError: string | null;
  onSubmit: () => void;
  /** Receipt capture: the "Capturar ticket" button or the read receipt. */
  receiptSlot?: React.ReactNode;
  /** Fields to highlight for a second look (from a read receipt). */
  check?: readonly CheckField[];
  /** The attachment picker (hidden when the receipt photo is attached). */
  showAttachment?: boolean;
}) {
  const t = useTranslations('newEntry');
  const locale = useLocale();
  const today = todayKey();

  const accountItems = React.useMemo(
    () => accountOptions(accounts),
    [accounts],
  );
  const categoryItems = React.useMemo(
    () => categoryOptions(categories, draft.type, locale),
    [categories, draft.type, locale],
  );

  // Fill what the user hasn't set from the typed name (history, then AI).
  const suggestion = useEntrySuggestion(draft);
  const payableIds = React.useMemo(
    () => new Set(payable.map((o) => o.occurrenceId)),
    [payable],
  );
  React.useEffect(() => {
    if (!suggestion) return;
    const next = applyEntrySuggestion(draft, suggestion, payableIds);
    if (next !== draft) onChange(next);
  }, [draft, suggestion, payableIds, onChange]);
  const marks = suggestedMarks(draft);

  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const isExpense = draft.type === 'expense';
  const checkClass = (field: CheckField) =>
    check.includes(field) ? CHECK_CLASS : undefined;
  const paying =
    isExpense && draft.pays
      ? payable.find((o) => o.occurrenceId === draft.pays)
      : undefined;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4"
    >
      {paying && !marks.payment ? <PaysBand option={paying} /> : null}
      {receiptSlot}
      <AmountField
        value={draft.amount}
        onChange={(amount) => set({ amount })}
        currency={currencyOf(accounts, draft.accountId)}
        error={errors.amount && t(`validation.${errors.amount}`)}
        autoFocus={showAttachment}
        className={checkClass('amount')}
      />
      <div className="flex flex-col gap-1">
        <Input
          label={
            isExpense ? t('fields.merchantExpense') : t('fields.merchantIncome')
          }
          placeholder={
            isExpense
              ? t('fields.merchantExpensePlaceholder')
              : t('fields.merchantIncomePlaceholder')
          }
          value={draft.merchant}
          onChange={(e) => set({ merchant: e.target.value })}
          maxLength={120}
          autoComplete="off"
          className={checkClass('merchant')}
        />
        {paying && marks.payment ? (
          <PaymentSuggestion
            option={paying}
            onUndo={() => onChange(touchEntryField(draft, 'pays', { pays: null }))}
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <Combobox
          label={t('fields.category')}
          options={categoryItems}
          value={draft.categoryId}
          onChange={(categoryId) =>
            onChange(touchEntryField(draft, 'category', { categoryId }))
          }
          placeholder={t('fields.categoryPlaceholder')}
          searchPlaceholder={t('fields.categorySearch')}
          emptyText={t('fields.categoryEmpty')}
          clearable
        />
        {marks.category ? (
          <SuggestedHint
            label={t(
              marks.category === 'ai'
                ? 'fields.categorySuggestedAi'
                : 'fields.categorySuggested',
            )}
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <Combobox
          label={t('fields.account')}
          options={accountItems}
          value={draft.accountId}
          onChange={(accountId) =>
            onChange(touchEntryField(draft, 'account', { accountId }))
          }
          placeholder={t('fields.accountPlaceholder')}
          searchPlaceholder={t('fields.accountSearch')}
          emptyText={t('fields.accountEmpty')}
          error={errors.accountId && t(`validation.${errors.accountId}`)}
          className={checkClass('accountId')}
        />
        {marks.account ? (
          <SuggestedHint label={t('fields.accountSuggested')} />
        ) : null}
      </div>
      <DatePicker
        label={t('fields.date')}
        value={draft.date}
        onChange={(date) => set({ date })}
        max={today}
        locale={locale}
        placeholder={t('fields.datePlaceholder')}
        required
        error={errors.date && t(`validation.${errors.date}`)}
        className={checkClass('date')}
      />
      <Textarea
        label={t('fields.note')}
        placeholder={t('fields.notePlaceholder')}
        value={draft.note}
        onChange={(e) => set({ note: e.target.value })}
        rows={2}
        maxLength={255}
      />
      {showAttachment ? (
        <AttachmentField file={file} onFileChange={onFileChange} />
      ) : null}
      {isExpense && (payable.length > 0 || paysLocked) ? (
        <PaysField
          draft={draft}
          onChange={(next) => onChange(touchEntryField(next, 'pays'))}
          options={payable}
          locked={paysLocked}
        />
      ) : null}
      {submitError ? (
        <p role="alert" className="text-sm text-expense">
          {submitError}
        </p>
      ) : null}
      <Button type="submit" disabled={busy} className="w-full">
        {busy ? busyLabel : t(`submit.${draft.type}`)}
      </Button>
    </form>
  );
}
