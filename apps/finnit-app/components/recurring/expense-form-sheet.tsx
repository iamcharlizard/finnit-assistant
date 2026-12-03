import * as React from 'react';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import {
  recurringErrorMessage,
  saveRecurring,
  type SaveTarget,
} from '@finnit/core/recurring/api';
import {
  NAME_MAX,
  formOfExpense,
  hasErrors,
  newRecurringForm,
  validateRecurringForm,
  type FormErrorCode,
  type FormErrors,
  type RecurringForm,
} from '@finnit/core/recurring/form';
import type {
  ApiRecurringCategory,
  ApiRecurringExpense,
} from '@finnit/core/recurring/types';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { AmountFields } from './expense-form/amount-fields';
import { LinkFields } from './expense-form/link-fields';
import { ScheduleFields } from './expense-form/schedule-fields';

/** What the sheet opens on: a new recurring expense or one to edit. */
export type ExpenseFormSubject =
  | { mode: 'create' }
  | { mode: 'edit'; expense: ApiRecurringExpense };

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
  const gql = useGql();
  const [{ form: initial, target }] = React.useState(
    (): { form: RecurringForm; target: SaveTarget } => {
      if (subject.mode === 'edit') {
        const form = formOfExpense(subject.expense);
        return {
          form,
          target: { mode: 'edit', id: subject.expense.id, initial: form },
        };
      }
      return {
        form: newRecurringForm({
          today: todayKey(),
          currency: defaultCurrency,
        }),
        target: { mode: 'create' },
      };
    },
  );
  const [form, setForm] = React.useState(initial);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const errorText = (code: FormErrorCode | undefined) =>
    code ? t(`recurring.validation.${code}`) : undefined;

  function update(patch: Partial<RecurringForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch))
        delete next[key as keyof RecurringForm];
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
  const section = { form, errors, update, errorText };

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={editing ? tf('editTitle') : tf('createTitle')}
      description={
        editing
          ? tf('editDescription', { name: subject.expense.name })
          : tf('createDescription')
      }
      closeLabel={tc('close')}
      footer={
        <Button
          label={saving ? tf('saving') : editing ? tf('save') : tf('create')}
          onPress={() => void save()}
          disabled={saving}
          className="w-full"
        />
      }
    >
      <SheetBody maxHeight={620}>
        <Input
          label={tf('name')}
          value={form.name}
          maxLength={NAME_MAX}
          placeholder={tf('namePlaceholder')}
          onChangeText={(name) => update({ name })}
          error={errorText(errors.name)}
        />
        <ScheduleFields {...section} />
        <AmountFields {...section} editing={editing} />
        <LinkFields {...section} accounts={accounts} categories={categories} />
        {submitError ? (
          <Text accessibilityRole="alert" className="text-sm text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
