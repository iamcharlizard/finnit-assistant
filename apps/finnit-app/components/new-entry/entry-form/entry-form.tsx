import * as React from 'react';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import { applyEntrySuggestion, suggestedMarks, touchEntryField } from '@finnit/core/new-entry/entry-suggestion';
import { currencyOf, type EntryDraft, type EntryErrors } from '@finnit/core/new-entry/form';
import type { EntryAccount, EntryCategory } from '@finnit/core/new-entry/graphql';
import { accountOptions, categoryOptions } from '@finnit/core/new-entry/options';
import type { CheckField } from '@finnit/core/receipts/prefill';
import type { PayableOption } from '@finnit/core/recurring/pay';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Textarea } from '@finnit/ui-native/components/ui/textarea';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocale } from '@/lib/i18n/i18n-provider';
import { AmountField } from '../amount-field';
import { PaysBand, PaysField } from '../pays-field';
import { PaymentSuggestion } from './fields/payment-suggestion';
import { SuggestedHint } from './fields/suggested-hint';
import { useEntrySuggestion } from './use-entry-suggestion';

/**
 * Gasto or ingreso: amount, then the name, from which the category, the
 * account and the payment it pays are suggested (`suggestEntryFields`);
 * then date, note and "Avanzado" ("Es el pago de…").
 */
export function EntryForm({
  draft,
  onChange,
  accounts,
  categories,
  errors,
  busy,
  submitError,
  check = [],
  payable = [],
  paysLocked = false,
}: {
  /** The payments an expense can pay ("Avanzado" → "Es el pago de…"). */
  payable?: PayableOption[];
  /** Opened from a payment: what it pays is fixed. */
  paysLocked?: boolean;
  /** Fields to double-check after a receipt was read (amber outline). */
  check?: readonly CheckField[];
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  accounts: EntryAccount[];
  categories: EntryCategory[];
  errors: EntryErrors;
  busy: boolean;
  submitError: string | null;
}) {
  const t = useTranslations('newEntry');
  const tc = useTranslations('common');
  const tr = useTranslations('receipts');
  const marked = (field: CheckField) => (check.includes(field) ? 'border-amber-500' : undefined);
  const { locale } = useLocale();
  const today = todayKey();
  const accountItems = React.useMemo(() => accountOptions(accounts).map(({ value, label }) => ({ value, label })), [accounts]);
  const categoryItems = React.useMemo(
    () =>
      categoryOptions(categories, draft.type, locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, draft.type, locale],
  );

  // Fill what the user hasn't set from the typed name (history, then AI).
  const suggestion = useEntrySuggestion(draft);
  const payableIds = React.useMemo(() => new Set(payable.map((o) => o.occurrenceId)), [payable]);
  React.useEffect(() => {
    if (!suggestion) return;
    const next = applyEntrySuggestion(draft, suggestion, payableIds);
    if (next !== draft) onChange(next);
  }, [draft, suggestion, payableIds, onChange]);
  const marks = suggestedMarks(draft);

  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const isExpense = draft.type === 'expense';
  const merchantRef = React.useRef<React.ComponentRef<typeof Input> | null>(null);
  const noteRef = React.useRef<React.ComponentRef<typeof Input> | null>(null);
  const paying = isExpense && draft.pays ? payable.find((o) => o.occurrenceId === draft.pays) : undefined;

  return (
    <TwView className="gap-4">
      {paying && !marks.payment ? <PaysBand option={paying} /> : null}
      {check.length > 0 ? <Text className="rounded-xl bg-[rgba(245,158,11,0.1)] p-3 text-xs">{tr('checkFields')}</Text> : null}
      <AmountField
        value={draft.amount}
        onChange={(amount) => set({ amount })}
        currency={currencyOf(accounts, draft.accountId)}
        error={errors.amount && t(`validation.${errors.amount}`)}
        autoFocus={check.length === 0}
        // "Listo" goes on to the name, which fills in the rest.
        onDone={() => merchantRef.current?.focus()}
        className={marked('amount')}
      />
      <TwView className="gap-1">
        <Input
          label={isExpense ? t('fields.merchantExpense') : t('fields.merchantIncome')}
          placeholder={isExpense ? t('fields.merchantExpensePlaceholder') : t('fields.merchantIncomePlaceholder')}
          value={draft.merchant}
          onChangeText={(merchant) => set({ merchant })}
          maxLength={120}
          autoCorrect={false}
          className={marked('merchant')}
          ref={merchantRef}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => noteRef.current?.focus()}
        />
        {paying && marks.payment ? (
          <PaymentSuggestion option={paying} onUndo={() => onChange(touchEntryField(draft, 'pays', { pays: null }))} />
        ) : null}
      </TwView>
      <TwView className="gap-1">
        <Select
          label={t('fields.category')}
          options={categoryItems}
          value={draft.categoryId ?? null}
          onValueChange={(categoryId) => onChange(touchEntryField(draft, 'category', { categoryId }))}
          placeholder={t('fields.categoryPlaceholder')}
          searchable
          searchPlaceholder={t('fields.categorySearch')}
          emptyLabel={t('fields.categoryEmpty')}
          closeLabel={tc('close')}
        />
        {marks.category ? (
          <SuggestedHint label={t(marks.category === 'ai' ? 'fields.categorySuggestedAi' : 'fields.categorySuggested')} />
        ) : null}
      </TwView>
      <TwView className="gap-1">
        <Select
          label={t('fields.account')}
          options={accountItems}
          value={draft.accountId ?? null}
          onValueChange={(accountId) => onChange(touchEntryField(draft, 'account', { accountId }))}
          placeholder={t('fields.accountPlaceholder')}
          searchable={accountItems.length > 6}
          searchPlaceholder={t('fields.accountSearch')}
          emptyLabel={t('fields.accountEmpty')}
          error={errors.accountId && t(`validation.${errors.accountId}`)}
          closeLabel={tc('close')}
          className={marked('accountId')}
        />
        {marks.account ? <SuggestedHint label={t('fields.accountSuggested')} /> : null}
      </TwView>
      <DatePicker
        label={t('fields.date')}
        locale={locale}
        value={draft.date}
        onChange={(date) => set({ date })}
        max={today}
        placeholder={t('fields.datePlaceholder')}
        error={errors.date && t(`validation.${errors.date}`)}
        closeLabel={tc('close')}
        className={marked('date')}
      />
      <Textarea
        label={t('fields.note')}
        placeholder={t('fields.notePlaceholder')}
        value={draft.note}
        onChangeText={(note) => set({ note })}
        ref={noteRef}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        maxLength={255}
      />
      {isExpense && (payable.length > 0 || paysLocked) ? (
        <PaysField
          draft={draft}
          onChange={(next) => onChange(touchEntryField(next, 'pays'))}
          options={payable}
          locked={paysLocked}
        />
      ) : null}
      {submitError ? (
        <Text accessibilityRole="alert" className="text-sm text-expense">
          {submitError}
        </Text>
      ) : null}
    </TwView>
  );
}
