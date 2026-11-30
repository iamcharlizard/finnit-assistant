'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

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
import { MoneyInput } from '@finnit/ui/components/ui/money-input';

import {
  budgetErrorMessage,
  saveBudget,
  type BudgetTarget,
} from '@finnit/core/budgets/api';
import {
  capsSum,
  hasBudgetErrors,
  totalBelowCaps,
  validateBudgetForm,
  type BudgetForm,
  type BudgetFormErrors,
  type CapRow,
} from '@finnit/core/budgets/form';
import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import { formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { CapField } from './cap-field';

/**
 * Create or edit a month's budget: an optional overall limit and caps per
 * category (top-level categories or subcategories). Mounted while open.
 */
export function BudgetDialog({
  target,
  initial,
  monthLabel,
  currency,
  categories,
  onClose,
  onSaved,
}: {
  target: BudgetTarget;
  initial: BudgetForm;
  monthLabel: string;
  currency: string;
  categories: BudgetCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tf = useTranslations('budgets.form');
  const locale = useLocale();
  const [form, setForm] = React.useState(initial);
  const [errors, setErrors] = React.useState<BudgetFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const nextKey = React.useRef(0);

  const allOptions = React.useMemo(
    () => budgetCategoryOptions(categories, locale),
    [categories, locale],
  );
  const nameOf = (categoryId: string) =>
    categories.find((c) => c.id === categoryId)?.name ?? tf('newCap');

  function update(patch: Partial<BudgetForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors({});
  }

  function updateRow(key: string, patch: Partial<CapRow>) {
    update({
      caps: form.caps.map((row) =>
        row.key === key ? { ...row, ...patch } : row,
      ),
    });
  }

  function addRow() {
    nextKey.current += 1;
    update({
      caps: [
        ...form.caps,
        { key: `new-${nextKey.current}`, categoryId: '', amount: '' },
      ],
    });
  }

  const guard = useConflictGuard(
    'Budget',
    target.mode === 'edit' ? target.id : null,
    target.mode === 'edit' ? target.version : null,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateBudgetForm(form);
    setErrors(found);
    if (hasBudgetErrors(found)) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await guard((run) => saveBudget(form, target, run));
      exit.after(onSaved)();
    } catch (error) {
      if (isConflictReloaded(error)) return exit.close(onClose);
      setSubmitError(budgetErrorMessage(error, t));
      setSaving(false);
    }
  }

  const sum = formatMoney(capsSum(form), currency, locale);
  const isEdit = target.mode === 'edit';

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
            <DialogTitle>
              {isEdit
                ? tf('editTitle', { month: monthLabel })
                : tf('createTitle', { month: monthLabel })}
            </DialogTitle>
            <DialogDescription>{tf('description')}</DialogDescription>
          </DialogHeader>

          <DialogBody>
            <div className="flex flex-col gap-1">
              <MoneyInput
                label={tf('total')}
                placeholder={tf('totalPlaceholder')}
                value={form.total}
                onValueChange={(value) => update({ total: value })}
                error={
                  errors.total
                    ? t(`budgets.validation.${errors.total}`)
                    : undefined
                }
              />
              <p className="px-1 text-xs text-on-surface-variant">
                {tf('totalHint')}
              </p>
            </div>

            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 px-1 text-sm font-bold text-on-background">
                {tf('caps')}
              </legend>
              {form.caps.length > 0 ? (
                <ul className="flex flex-col gap-3">
                  {form.caps.map((row) => {
                    const usedElsewhere = new Set(
                      form.caps
                        .filter((other) => other.key !== row.key)
                        .map((other) => other.categoryId),
                    );
                    return (
                      <CapField
                        key={row.key}
                        row={row}
                        options={allOptions.map((option) => ({
                          ...option,
                          disabled: usedElsewhere.has(option.value),
                        }))}
                        categoryLabel={nameOf(row.categoryId)}
                        errors={errors.caps?.[row.key]}
                        onChange={(patch) => updateRow(row.key, patch)}
                        onRemove={() =>
                          update({
                            caps: form.caps.filter(
                              (other) => other.key !== row.key,
                            ),
                          })
                        }
                      />
                    );
                  })}
                </ul>
              ) : (
                <p className="px-1 text-sm text-on-surface-variant">
                  {tf('noCaps')}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addRow}
                >
                  <Plus aria-hidden /> {tf('addCap')}
                </Button>
                {form.caps.length > 0 ? (
                  <span className="text-xs text-on-surface-variant tabular-nums">
                    {tf('capsSum', { amount: sum })}
                  </span>
                ) : null}
              </div>
              <p className="px-1 text-xs text-on-surface-variant">
                {tf('capsHint')}
              </p>
            </fieldset>

            {totalBelowCaps(form) ? (
              <p className="rounded-input bg-amber-500/10 p-3 text-xs text-on-background">
                {tf('totalBelowCaps', { amount: sum })}
              </p>
            ) : null}
            {errors.form ? (
              <p role="alert" className="text-[13px] text-expense">
                {t('budgets.validation.empty')}
              </p>
            ) : hasBudgetErrors(errors) ? (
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
              {saving ? tf('saving') : isEdit ? tf('save') : tf('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
