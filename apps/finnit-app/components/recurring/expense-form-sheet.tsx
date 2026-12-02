import * as React from 'react';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { accountOptions, categoryOptions } from '@finnit/core/new-entry/options';
import { recurringErrorMessage, saveRecurring, type SaveTarget } from '@finnit/core/recurring/api';
import {
  NAME_MAX,
  NOTES_MAX,
  PATTERN_MAX,
  formOfExpense,
  hasErrors,
  newRecurringForm,
  validateRecurringForm,
  type FormErrorCode,
  type FormErrors,
  type RecurringForm,
} from '@finnit/core/recurring/form';
import {
  CURRENCIES,
  RECURRING_FREQUENCIES,
  RECURRING_KINDS,
  TRACKING_MODES,
  type ApiRecurringCategory,
  type ApiRecurringExpense,
} from '@finnit/core/recurring/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';
import { Textarea } from '@finnit/ui-native/components/ui/textarea';

import { useGql } from '@/lib/graphql/runner';
import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';

const NONE = 'none';

/** What the sheet opens on: a new recurring expense or one to edit. */
export type ExpenseFormSubject = { mode: 'create' } | { mode: 'edit'; expense: ApiRecurringExpense };

/**
 * Create or edit a recurring payment (the web's ExpenseDialog): name, kind,
 * how it is tracked, how often, dates, amount (and its price in another
 * currency), account, category, the bank text that identifies it and
 * notes. Mounted while open.
 */
export function ExpenseFormSheet({
  subject,
  accounts,
  categories,
  defaultCurrency,
  onClose,
  onSaved,
}: {
  subject: ExpenseFormSubject;
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
  defaultCurrency: string;
  onClose: () => void;
  /** `changed` is false when an edit changed nothing. */
  onSaved: (changed: boolean, name: string) => void;
}) {
  const t = useTranslations();
  const tf = useTranslations('recurring.form');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const { locale } = useLocale();
  const gql = useGql();
  const [{ form: initial, target }] = React.useState((): { form: RecurringForm; target: SaveTarget } => {
    if (subject.mode === 'edit') {
      const form = formOfExpense(subject.expense);
      return { form, target: { mode: 'edit', id: subject.expense.id, initial: form } };
    }
    return { form: newRecurringForm({ today: todayKey(), currency: defaultCurrency }), target: { mode: 'create' } };
  });
  const [form, setForm] = React.useState(initial);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const accountItems = React.useMemo(
    () => [{ value: NONE, label: tf('accountPlaceholder') }, ...accountOptions(accounts).map(({ value, label }) => ({ value, label }))],
    [accounts, tf],
  );
  const categoryItems = React.useMemo(
    () => [
      { value: NONE, label: tf('categoryPlaceholder') },
      ...categoryOptions(categories, 'expense', locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    ],
    [categories, locale, tf],
  );
  const errorText = (code: FormErrorCode | undefined) => (code ? t(`recurring.validation.${code}`) : undefined);

  function update(patch: Partial<RecurringForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof RecurringForm];
      if ('startDate' in patch) delete next.endDate;
      if ('installmentsTotal' in patch) delete next.installmentsPaid;
      if ('originalCurrency' in patch) delete next.originalAmount;
      if ('originalAmount' in patch) delete next.originalCurrency;
      return next;
    });
  }

  async function save() {
    const found = validateRecurringForm(form);
    setErrors(found);
    if (hasErrors(found)) {
      setSubmitError(tf('fixErrors'));
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      const changed = await saveRecurring(form, target, gql);
      onSaved(changed, form.name.trim());
    } catch (error) {
      setSubmitError(recurringErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  const editing = subject.mode === 'edit';
  const originalCurrencies = [...new Set<string>([...CURRENCIES, form.originalCurrency.toUpperCase()].filter((c) => c && c !== form.currency))];

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={editing ? tf('editTitle') : tf('createTitle')}
      description={editing ? tf('editDescription', { name: subject.expense.name }) : tf('createDescription')}
      closeLabel={tc('close')}
      footer={<Button label={saving ? tf('saving') : editing ? tf('save') : tf('create')} onPress={() => void save()} disabled={saving} className="w-full" />}
    >
      <SheetBody maxHeight={620}>
        <Input label={tf('name')} value={form.name} maxLength={NAME_MAX} placeholder={tf('namePlaceholder')} onChangeText={(name) => update({ name })} error={errorText(errors.name)} />
        <Select
          label={tf('kind')}
          options={RECURRING_KINDS.map((kind) => ({ value: kind, label: t(`finance.recurringKinds.${kind}`) }))}
          value={form.kind}
          onValueChange={(kind) => update({ kind })}
          closeLabel={tc('close')}
        />
        <Select
          label={tf('trackingMode')}
          options={TRACKING_MODES.map((mode) => ({
            value: mode,
            label: t(`recurring.trackingModes.${mode}.label`),
            hint: t(`recurring.trackingModes.${mode}.help`),
          }))}
          value={form.trackingMode}
          onValueChange={(trackingMode) => update({ trackingMode })}
          closeLabel={tc('close')}
        />
        <TwView className="flex-row gap-3">
          <TwView className="flex-[2]">
            <Select
              label={tf('frequency')}
              options={RECURRING_FREQUENCIES.map((frequency) => ({ value: frequency, label: t(`recurring.frequencies.${frequency}`) }))}
              value={form.frequency}
              onValueChange={(frequency) => update({ frequency })}
              closeLabel={tc('close')}
            />
          </TwView>
          <TwView className="flex-1">
            <NumberInput label={tf('interval')} value={form.interval} maxDigits={2} onValueChange={(interval) => update({ interval })} error={errorText(errors.interval)} />
          </TwView>
        </TwView>
        <Text className="-mt-2 px-1 text-xs text-on-surface-variant">{tf('intervalHint')}</Text>
        <DatePicker
          label={tf('startDate')}
          locale={locale}
          value={form.startDate || undefined}
          onChange={(day) => update({ startDate: day ?? '' })}
          placeholder={tf('datePlaceholder')}
          error={errorText(errors.startDate)}
          closeLabel={tc('close')}
        />
        <DatePicker
          label={tf('endDate')}
          locale={locale}
          value={form.endDate || undefined}
          onChange={(day) => update({ endDate: day ?? '' })}
          min={form.startDate || undefined}
          placeholder={tf('endDatePlaceholder')}
          error={errorText(errors.endDate)}
          clearable
          clearLabel={tf('clearEndDate')}
          closeLabel={tc('close')}
        />
        <TwView className="flex-row gap-3">
          <TwView className="flex-[2]">
            <MoneyInput label={tf('amount')} currency={form.currency || undefined} value={form.amount} onValueChange={(amount) => update({ amount })} error={errorText(errors.amount)} />
          </TwView>
          <TwView className="flex-1">
            <Select
              label={tf('currency')}
              options={[...new Set<string>([...CURRENCIES, form.currency])].map((currency) => ({ value: currency, label: currency }))}
              value={form.currency}
              onValueChange={(currency) => update({ currency })}
              disabled={editing}
              closeLabel={tc('close')}
            />
          </TwView>
        </TwView>
        {editing ? <Text className="-mt-2 px-1 text-xs text-on-surface-variant">{tf('currencyFixed')}</Text> : null}
        <TwView className="flex-row items-center justify-between gap-3 px-1">
          <TwView className="flex-1 gap-0.5">
            <Text weight="medium" className="text-sm">
              {tf('variable')}
            </Text>
            <Text className="text-xs text-on-surface-variant">{tf('variableHint')}</Text>
          </TwView>
          <Switch checked={form.isVariableAmount} onCheckedChange={(isVariableAmount) => update({ isVariableAmount })} accessibilityLabel={tf('variable')} />
        </TwView>

        <TwView className="gap-2 rounded-2xl border border-outline p-3">
          <Text weight="medium" className="text-sm">
            {tf('originalTitle')}
          </Text>
          <TwView className="flex-row gap-3">
            <TwView className="flex-[2]">
              <MoneyInput
                label={tf('originalAmount')}
                currency={/^[a-z]{3}$/i.test(form.originalCurrency) ? form.originalCurrency.toUpperCase() : undefined}
                value={form.originalAmount}
                onValueChange={(originalAmount) => update({ originalAmount })}
                error={errorText(errors.originalAmount)}
              />
            </TwView>
            <TwView className="flex-1">
              <Select
                label={tf('originalCurrency')}
                options={[{ value: NONE, label: '—' }, ...originalCurrencies.map((currency) => ({ value: currency, label: currency }))]}
                value={form.originalCurrency.toUpperCase() || NONE}
                onValueChange={(value) => update({ originalCurrency: value === NONE ? '' : value })}
                error={errorText(errors.originalCurrency)}
                closeLabel={tc('close')}
              />
            </TwView>
          </TwView>
          <Text className="px-1 text-xs text-on-surface-variant">{tf('originalHint')}</Text>
        </TwView>

        {form.kind === 'installment' ? (
          <TwView className="flex-row gap-3">
            <TwView className="flex-1">
              <NumberInput
                label={tf('installmentsTotal')}
                maxDigits={3}
                value={form.installmentsTotal}
                onValueChange={(installmentsTotal) => update({ installmentsTotal })}
                error={errorText(errors.installmentsTotal)}
              />
            </TwView>
            <TwView className="flex-1">
              <NumberInput
                label={tf('installmentsPaid')}
                maxDigits={3}
                value={form.installmentsPaid}
                onValueChange={(installmentsPaid) => update({ installmentsPaid })}
                error={errorText(errors.installmentsPaid)}
              />
            </TwView>
          </TwView>
        ) : null}

        <Select
          label={tf('account')}
          options={accountItems}
          value={form.accountId || NONE}
          onValueChange={(accountId) => update({ accountId: accountId === NONE ? '' : accountId })}
          searchable={accountItems.length > 6}
          searchPlaceholder={tf('accountSearch')}
          emptyLabel={tf('noResults')}
          closeLabel={tc('close')}
        />
        <Select
          label={tf('category')}
          options={categoryItems}
          value={form.categoryId || NONE}
          onValueChange={(categoryId) => update({ categoryId: categoryId === NONE ? '' : categoryId })}
          searchable
          searchPlaceholder={tf('categorySearch')}
          emptyLabel={tf('noResults')}
          closeLabel={tc('close')}
        />
        <TwView className="gap-1">
          <Input
            label={tf('merchantPattern')}
            value={form.merchantPattern}
            maxLength={PATTERN_MAX}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder={tf('merchantPatternPlaceholder')}
            onChangeText={(merchantPattern) => update({ merchantPattern })}
            error={errorText(errors.merchantPattern)}
          />
          <Text className="px-1 text-xs text-on-surface-variant">{tf('merchantPatternHint')}</Text>
        </TwView>
        <Textarea
          label={tf('notes')}
          value={form.notes}
          maxLength={NOTES_MAX}
          placeholder={tf('notesPlaceholder')}
          onChangeText={(notes) => update({ notes })}
          error={errorText(errors.notes)}
        />
        {submitError ? (
          <Text accessibilityRole="alert" className="text-sm text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
