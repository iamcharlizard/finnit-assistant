import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Sparkles } from 'lucide-react-native';

import { todayKey } from '@finnit/core/finance/dates';
import {
  applySuggestedCategory,
  currencyOf,
  merchantQuery,
  type EntryDraft,
  type EntryErrors,
} from '@finnit/core/new-entry/form';
import {
  SUGGEST_CATEGORY_QUERY,
  type EntryAccount,
  type EntryCategory,
} from '@finnit/core/new-entry/graphql';
import {
  accountOptions,
  categoryOptions,
} from '@finnit/core/new-entry/options';
import type { CheckField } from '@finnit/core/receipts/prefill';
import type { PayableOption } from '@finnit/core/recurring/pay';
import { TwView } from '@finnit/ui-native/lib/tw';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Textarea } from '@finnit/ui-native/components/ui/textarea';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocale } from '@/lib/i18n/i18n-provider';
import { AmountField } from './amount-field';
import { PaysBand, PaysField } from './pays-field';

/** The category the merchant's history suggests, once the merchant settles (500 ms). */
function useCategorySuggestion(merchant: string): string | null {
  const gql = useGql();
  const [debounced, setDebounced] = React.useState(merchant);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(merchant), 500);
    return () => clearTimeout(timer);
  }, [merchant]);
  const query = merchantQuery(debounced);
  const [result, setResult] = React.useState<{
    query: string;
    categoryId: string | null;
  } | null>(null);
  React.useEffect(() => {
    if (!query) return;
    let cancelled = false;
    gql<{ suggestCategoryForMerchant: { id: string } | null }>(
      SUGGEST_CATEGORY_QUERY,
      { input: { merchantName: query } },
    )
      .then(
        (data) =>
          !cancelled &&
          setResult({
            query,
            categoryId: data.suggestCategoryForMerchant?.id ?? null,
          }),
      )
      .catch(() => !cancelled && setResult({ query, categoryId: null }));
    return () => {
      cancelled = true;
    };
  }, [query, gql]);
  return query && result?.query === query ? result.categoryId : null;
}

/** Gasto or ingreso: amount, account, date, merchant, category and a note. */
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
  const marked = (field: CheckField) =>
    check.includes(field) ? 'border-amber-500' : undefined;
  const { locale } = useLocale();
  const today = todayKey();
  const accountItems = React.useMemo(
    () =>
      accountOptions(accounts).map(({ value, label }) => ({ value, label })),
    [accounts],
  );
  const categoryItems = React.useMemo(
    () =>
      categoryOptions(categories, draft.type, locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, draft.type, locale],
  );
  const suggestedId = useCategorySuggestion(draft.merchant);
  React.useEffect(() => {
    const next = applySuggestedCategory(draft, suggestedId);
    if (next !== draft) onChange(next);
  }, [draft, suggestedId, onChange]);
  const showSuggested =
    !draft.categoryPicked &&
    suggestedId !== null &&
    draft.categoryId === suggestedId;
  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const isExpense = draft.type === 'expense';
  const merchantRef = React.useRef<React.ComponentRef<typeof Input> | null>(
    null,
  );
  const noteRef = React.useRef<React.ComponentRef<typeof Input> | null>(null);

  const paying = isExpense && draft.pays ? payable.find((o) => o.occurrenceId === draft.pays) : undefined;

  return (
    <TwView className="gap-4">
      {paying ? <PaysBand option={paying} /> : null}
      {check.length > 0 ? (
        <Text className="rounded-xl bg-[rgba(245,158,11,0.1)] p-3 text-xs">
          {tr('checkFields')}
        </Text>
      ) : null}
      <AmountField
        value={draft.amount}
        onChange={(amount) => set({ amount })}
        currency={currencyOf(accounts, draft.accountId)}
        error={errors.amount && t(`validation.${errors.amount}`)}
        autoFocus={check.length === 0}
        // With the account already picked, "Listo" goes on to the merchant.
        onDone={() => {
          if (draft.accountId) merchantRef.current?.focus();
        }}
        className={marked('amount')}
      />
      <Select
        label={t('fields.account')}
        options={accountItems}
        value={draft.accountId ?? null}
        onValueChange={(accountId) => set({ accountId })}
        placeholder={t('fields.accountPlaceholder')}
        searchable={accountItems.length > 6}
        searchPlaceholder={t('fields.accountSearch')}
        emptyLabel={t('fields.accountEmpty')}
        error={errors.accountId && t(`validation.${errors.accountId}`)}
        closeLabel={tc('close')}
        className={marked('accountId')}
      />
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
        onChangeText={(merchant) => set({ merchant })}
        maxLength={120}
        autoCorrect={false}
        className={marked('merchant')}
        ref={merchantRef}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => noteRef.current?.focus()}
      />
      <TwView className="gap-1">
        <Select
          label={t('fields.category')}
          options={categoryItems}
          value={draft.categoryId ?? null}
          onValueChange={(categoryId) =>
            set({ categoryId, categoryPicked: true })
          }
          placeholder={t('fields.categoryPlaceholder')}
          searchable
          searchPlaceholder={t('fields.categorySearch')}
          emptyLabel={t('fields.categoryEmpty')}
          closeLabel={tc('close')}
        />
        {showSuggested ? (
          <TwView className="flex-row items-center gap-1 px-1">
            <Icon icon={Sparkles} size={14} color="--violet-ink" />
            <Text className="text-xs text-on-surface-variant">
              {t('fields.categorySuggested')}
            </Text>
          </TwView>
        ) : null}
      </TwView>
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
        <PaysField draft={draft} onChange={onChange} options={payable} locked={paysLocked} />
      ) : null}
      {submitError ? (
        <Text accessibilityRole="alert" className="text-sm text-expense">
          {submitError}
        </Text>
      ) : null}
    </TwView>
  );
}
