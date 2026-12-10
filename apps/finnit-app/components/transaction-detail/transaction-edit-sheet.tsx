import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  renameChanged,
  renameFormOf,
  renameInput,
  validateRename,
  type NameSubject,
} from '@finnit/core/categorize/rename';
import type { DayKey } from '@finnit/core/finance/dates';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { categoryOptions } from '@finnit/core/new-entry/options';
import {
  SET_ALIAS_MUTATION,
  similarCategory,
  transactionErrorMessage,
  updateTransaction,
} from '@finnit/core/transaction-detail/api';
import { shownSuggestion } from '@finnit/core/transaction-detail/edit';
import {
  DESCRIPTION_MAX,
  MERCHANT_MAX,
  NOTES_MAX,
  buildUpdateInput,
  validateDetailForm,
  type DetailForm,
  type DetailFormErrors,
} from '@finnit/core/transaction-detail/form';
import type { DetailCategory, SimilarCategory } from '@finnit/core/transaction-detail/types';
import type { EditRules } from '@finnit/core/transaction-detail/view';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Textarea } from '@finnit/ui-native/components/ui/textarea';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Separator } from '@finnit/ui-native/components/ui/separator';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastSaved } from '@/lib/feedback/toasts';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { EditAccountField } from './edit-account-field';
import { EditCategoryField } from './edit-category-field';
import { EditNameFields } from './edit-name-fields';

/**
 * Editing a movement (the web's transaction-edit-dialog): its own name and
 * privacy, the category (with the "Sugerida" pill from the user's own
 * patterns), and the data the rules allow: account (a manual expense or
 * income recorded in the wrong one), amount, date, merchant, description,
 * notes.
 */
export function TransactionEditSheet({
  open,
  transactionId,
  initial,
  rules,
  subject,
  currency,
  accounts,
  categories,
  categoryKind,
  isTransfer,
  imported,
  today,
  onClose,
  onSaved,
}: {
  open: boolean;
  transactionId: string;
  initial: DetailForm;
  rules: EditRules;
  subject: NameSubject;
  currency: string;
  /** The accounts it can move to. */
  accounts: EntryAccount[];
  categories: DetailCategory[];
  categoryKind: 'expense' | 'income';
  isTransfer: boolean;
  imported: boolean;
  today: DayKey;
  onClose: () => void;
  /** Saved (the sheet already said how it went); `changed`: something did. */
  onSaved: (changed: boolean) => void;
}) {
  const t = useTranslations('transaction');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const [form, setForm] = React.useState(initial);
  const [name, setName] = React.useState(() => renameFormOf(subject));
  const [errors, setErrors] = React.useState<DetailFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [failure, setFailure] = React.useState<string | null>(null);
  const [similar, setSimilar] = React.useState<SimilarCategory | null>(null);
  const nameError = validateRename(name);

  const options = React.useMemo(
    () =>
      categoryOptions(categories, categoryKind, l.locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, categoryKind, l.locale],
  );
  const suggestion = shownSuggestion(similar, form.categoryId, options);

  const toAccount = accounts.find((a) => a.id === form.accountId);
  const moved = form.accountId !== initial.accountId && toAccount ? toAccount : null;
  // The amount is typed in the account's currency (the movement takes it on save).
  const shownCurrency = moved?.currency ?? currency;

  React.useEffect(() => {
    if (!open || !rules.category) return;
    let active = true;
    similarCategory(transactionId, gql)
      .then((s) => active && setSimilar(s))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, rules.category, transactionId, gql]);

  const set = <K extends keyof DetailForm>(key: K, value: DetailForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    const next = validateDetailForm(form, rules, today);
    setErrors(next);
    if (Object.keys(next).length > 0 || nameError) return;
    setSaving(true);
    setFailure(null);
    const input = buildUpdateInput(form, initial, rules);
    const nameChanged = renameChanged(subject, name);
    try {
      if (input) await updateTransaction(transactionId, input, gql);
    } catch (error) {
      setFailure(transactionErrorMessage(error, l.t));
      setSaving(false);
      return;
    }
    if (nameChanged) {
      try {
        await gql(SET_ALIAS_MUTATION, { id: transactionId, input: renameInput(name) });
      } catch (error) {
        setSaving(false);
        if (!input) {
          setFailure(transactionErrorMessage(error, l.t));
          return;
        }
        // The data is saved; only the name failed: say so and reload anyway.
        toast.warning(t('toasts.partialSaved'), { description: transactionErrorMessage(error, l.t) });
        onSaved(true);
        return;
      }
    }
    setSaving(false);
    if (!input && !nameChanged) toast.info(t('toasts.noChanges'));
    else toastSaved(t(savedKey(Boolean(input), subject.hasOwnAlias, renameInput(name).displayName)), l.t);
    onSaved(Boolean(input) || nameChanged);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t('editTitle')}
      description={t('editDescription')}
      closeLabel={tc('close')}
      // Always in view, right above the keyboard while typing.
      footer={<Button label={saving ? t('form.saving') : t('form.save')} onPress={save} disabled={saving} className="w-full" />}
    >
      <SheetBody>
        {imported ? <Text className="text-xs text-on-surface-variant">{t('editImported')}</Text> : null}
        {isTransfer ? <Text className="text-xs text-on-surface-variant">{t('editTransfer')}</Text> : null}

        <EditNameFields subject={subject} name={name} onChange={setName} />

        <Separator />

        {rules.account ? (
          <EditAccountField
            accounts={accounts}
            initialId={initial.accountId}
            value={form.accountId}
            currency={currency}
            onChange={(v) => set('accountId', v)}
          />
        ) : null}

        {rules.category ? (
          <EditCategoryField
            value={form.categoryId}
            options={options}
            suggestion={suggestion}
            onChange={(v) => set('categoryId', v)}
          />
        ) : null}

        {rules.amount ? (
          <MoneyInput
            label={t('form.amount')}
            value={form.amount}
            onValueChange={(amount) => set('amount', amount)}
            currency={shownCurrency}
            error={errors.amount ? t(`validation.${errors.amount}`) : undefined}
          />
        ) : null}
        {rules.date ? (
          <DatePicker
            label={t('form.date')}
            locale={l.locale}
            value={form.date}
            max={today}
            placeholder={t('form.datePlaceholder')}
            onChange={(date) => set('date', date ?? '')}
            error={errors.date ? t(`validation.${errors.date}`) : undefined}
            closeLabel={tc('close')}
          />
        ) : null}
        {rules.merchant ? (
          <Input
            label={t('form.merchant')}
            value={form.merchantName}
            onChangeText={(v) => set('merchantName', v)}
            placeholder={t('form.merchantPlaceholder')}
            maxLength={MERCHANT_MAX}
          />
        ) : null}
        {rules.description ? (
          <Input
            label={t('form.description')}
            value={form.description}
            onChangeText={(v) => set('description', v)}
            placeholder={t('form.descriptionPlaceholder')}
            maxLength={DESCRIPTION_MAX}
          />
        ) : null}
        {rules.notes ? (
          <Textarea
            label={t('form.notes')}
            value={form.notes}
            onChangeText={(v) => set('notes', v)}
            placeholder={t('form.notesPlaceholder')}
            maxLength={NOTES_MAX}
          />
        ) : null}

        {failure ? (
          <Text accessibilityRole="alert" className="text-sm text-expense">
            {failure}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}

/** What a save says: only the own name changed, or it was removed, or the movement. */
function savedKey(dataChanged: boolean, hadOwnName: boolean, newName: string | null) {
  if (dataChanged) return 'toasts.saved' as const;
  if (newName) return 'toasts.renamed' as const;
  return hadOwnName ? ('toasts.nameRemoved' as const) : ('toasts.saved' as const);
}
