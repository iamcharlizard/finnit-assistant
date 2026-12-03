'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type { ApiAccount } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import {
  recurringErrorMessage,
  saveRecurring,
} from '@finnit/core/recurring/api';
import {
  expenseDialogStart,
  type ExpenseDialogSubject,
} from '@finnit/core/recurring/dialog-start';
import {
  hasErrors,
  validateRecurringForm,
  type FormErrorCode,
  type FormErrors,
  type RecurringForm,
} from '@finnit/core/recurring/form';
import type { ApiRecurringCategory } from '@finnit/core/recurring/types';
import { AmountFields } from './expense-form/amount-fields';
import { AssignmentFields } from './expense-form/assignment-fields';
import type { ExpenseFieldsProps } from './expense-form/field-props';
import { NameFields } from './expense-form/name-fields';
import { ScheduleFields } from './expense-form/schedule-fields';
import { TrackingModeField } from './tracking-mode-field';

export type { ExpenseDialogSubject };

/**
 * Create, edit or accept-a-suggestion form for a recurring payment. Mounted
 * while open, so it starts from the subject's values.
 */
export function ExpenseDialog({
  subject,
  accounts,
  categories,
  defaultCurrency,
  onClose,
  onSaved,
  onSwitchToLoan,
}: {
  subject: ExpenseDialogSubject;
  accounts: ApiAccount[];
  categories: ApiRecurringCategory[];
  defaultCurrency: string;
  onClose: () => void;
  /** After saving; `changed` is false when an edit changed nothing. */
  onSaved: (changed: boolean, name: string) => void;
  /** A suggestion marked as a loan is saved as one (its own dialog). */
  onSwitchToLoan?: () => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('recurring.form');
  const [{ form: initialForm, target }] = React.useState(() =>
    expenseDialogStart(subject, defaultCurrency),
  );
  const [form, setForm] = React.useState(initialForm);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const errorText = (code: FormErrorCode | undefined) =>
    code ? t(`recurring.validation.${code}`) : undefined;

  function update(patch: Partial<RecurringForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) {
        delete next[key as keyof RecurringForm];
      }
      if ('startDate' in patch) delete next.endDate;
      if ('installmentsTotal' in patch) delete next.installmentsPaid;
      return next;
    });
  }

  const fields: ExpenseFieldsProps = { form, errors, update, errorText };

  const guard = useConflictGuard(
    'RecurringExpense',
    target.mode === 'edit' ? target.id : null,
    subject.mode === 'edit' ? subject.expense.version : null,
    subject.mode === 'edit'
      ? (subject.expense as unknown as Record<string, unknown>)
      : null,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateRecurringForm(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    setSubmitError(null);
    try {
      const changed = await guard((run) => saveRecurring(form, target, run));
      exit.after(onSaved)(changed, form.name.trim());
    } catch (error) {
      if (isConflictReloaded(error)) return exit.close(onClose);
      setSubmitError(recurringErrorMessage(error, t));
      setSaving(false);
    }
  }

  const title =
    subject.mode === 'edit'
      ? tf('editTitle')
      : subject.mode === 'suggestion'
        ? tf('suggestionTitle')
        : tf('createTitle');
  const description =
    subject.mode === 'edit'
      ? tf('editDescription', { name: subject.expense.name })
      : subject.mode === 'suggestion'
        ? tf('suggestionDescription')
        : tf('createDescription');
  const submitLabel =
    subject.mode === 'edit'
      ? tf('save')
      : subject.mode === 'suggestion'
        ? tf('accept')
        : tf('create');

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-2xl"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <DialogBody>
            {subject.mode === 'suggestion' ? (
              <p className="flex items-center gap-2 rounded-input bg-accent-neon/10 p-3 text-xs text-on-background">
                <Sparkles
                  aria-hidden
                  className="size-4 shrink-0 text-violet-ink"
                />
                {tf('suggestionNote', {
                  merchant: subject.suggestion.merchant,
                })}
              </p>
            ) : null}

            <NameFields {...fields} />

            {form.kind === 'loan' && onSwitchToLoan ? (
              <div className="flex flex-wrap items-center gap-3 rounded-input bg-highlight/10 p-3 text-sm text-on-background">
                <p className="flex-1">{tf('loanSwitchHint')}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => exit.close(onSwitchToLoan)}
                >
                  {tf('loanSwitch')}
                </Button>
              </div>
            ) : null}

            <TrackingModeField
              value={form.trackingMode}
              onChange={(trackingMode) => update({ trackingMode })}
            />

            <ScheduleFields {...fields} />
            <AmountFields {...fields} mode={subject.mode} />
            <AssignmentFields
              {...fields}
              accounts={accounts}
              categories={categories}
            />

            {hasErrors(errors) ? (
              <p role="alert" className="text-[13px] text-expense">
                {tf('fixErrors')}
              </p>
            ) : null}
            {submitError ? (
              <p role="alert" className="text-[13px] text-expense">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" variant="secondary" disabled={saving}>
              {saving ? tf('saving') : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
