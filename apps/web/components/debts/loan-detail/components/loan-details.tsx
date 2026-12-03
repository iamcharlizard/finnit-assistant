'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { toast } from '@finnit/ui/components/ui/toaster';

import type { BudgetCategory } from '@finnit/core/budgets/types';
import { debtErrorMessage, updateLoan } from '@finnit/core/debts/api';
import type { DetailFact } from '@finnit/core/debts/detail-view';
import { hasErrors } from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import {
  buildLoanUpdate,
  loanEditFormOf,
  validateLoanEdit,
  type LoanEditErrors,
  type LoanEditForm,
} from '@finnit/core/debts/loan-edit';
import type { ApiDebtDetail } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { LoanDetailsFields } from './loan-details-fields';

/**
 * What defines the loan. Read mode lists it; edit mode changes the name,
 * lender, amount, number of payments, date, fees and what it was for (the
 * API recomputes the payments when the terms change).
 */
export function LoanDetails({
  debt,
  facts,
  categories,
  today,
  onSaved,
}: {
  debt: ApiDebtDetail;
  facts: DetailFact[];
  categories: BudgetCategory[];
  today: DayKey;
  onSaved: () => void;
}) {
  const { t } = useLocalizer();
  const td = useTranslations('debts.detail');
  const [form, setForm] = React.useState<LoanEditForm | null>(null);
  // The version is read when editing starts.
  const guard = useConflictGuard(
    'Debt',
    form ? debt.id : null,
    debt.version,
    debt as unknown as Record<string, unknown>,
  );
  const [errors, setErrors] = React.useState<LoanEditErrors>({});
  const [saving, setSaving] = React.useState(false);

  function update(patch: Partial<LoanEditForm>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setErrors((current) => clearFieldErrors(current, patch));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const found = validateLoanEdit(form, debt, { today });
    setErrors(found);
    if (hasErrors(found)) return;
    const input = buildLoanUpdate(form, debt);
    if (!input) {
      setForm(null);
      return;
    }
    setSaving(true);
    try {
      await guard((run) => updateLoan(debt.id, input, run));
      toast.success(td('detailsSaved'));
      setForm(null);
      onSaved();
    } catch (error) {
      if (isConflictReloaded(error)) {
        setForm(null);
        return;
      }
      toast.error(debtErrorMessage(error, t));
    } finally {
      setSaving(false);
    }
  }

  if (!form) {
    return (
      <section
        aria-labelledby="loan-details"
        className="flex flex-col gap-3 rounded-card border border-outline bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="loan-details"
            className="text-lg font-bold text-on-background"
          >
            {td('detailsTitle')}
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setErrors({});
              setForm(loanEditFormOf(debt));
            }}
          >
            <Pencil aria-hidden /> {td('edit')}
          </Button>
        </div>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.key} className="flex flex-col gap-0.5">
              <dt className="text-xs text-on-surface-variant">{fact.label}</dt>
              <dd className="text-sm font-medium text-on-background tabular-nums">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-labelledby="loan-details-edit"
      className="flex flex-col gap-4 rounded-card border border-outline bg-surface p-4"
    >
      <h2
        id="loan-details-edit"
        className="text-lg font-bold text-on-background"
      >
        {td('editTitle')}
      </h2>
      <LoanDetailsFields
        debt={debt}
        form={form}
        errors={errors}
        update={update}
        categories={categories}
        today={today}
      />
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={() => setForm(null)}
        >
          {td('cancel')}
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? td('saving') : td('save')}
        </Button>
      </div>
    </form>
  );
}
