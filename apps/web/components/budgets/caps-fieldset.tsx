'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import type { ComboboxOption } from '@finnit/ui/components/ui/combobox';

import type { BudgetFormErrors, CapRow } from '@finnit/core/budgets/form';
import { CapField } from './cap-field';

/**
 * The budget dialog's caps per category: one row each (a category used by
 * another row is disabled), "add" and the caps' sum.
 */
export function CapsFieldset({
  caps,
  options,
  nameOf,
  errors,
  sum,
  onChange,
}: {
  caps: CapRow[];
  options: ComboboxOption[];
  /** The chosen category's name, for a row's remove button. */
  nameOf: (categoryId: string) => string;
  errors?: BudgetFormErrors['caps'];
  /** The caps' sum, formatted. */
  sum: string;
  onChange: (caps: CapRow[]) => void;
}) {
  const tf = useTranslations('budgets.form');
  const nextKey = React.useRef(0);

  function updateRow(key: string, patch: Partial<CapRow>) {
    onChange(caps.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addRow() {
    nextKey.current += 1;
    onChange([
      ...caps,
      { key: `new-${nextKey.current}`, categoryId: '', amount: '' },
    ]);
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 px-1 text-sm font-bold text-on-background">
        {tf('caps')}
      </legend>
      {caps.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {caps.map((row) => {
            const usedElsewhere = new Set(
              caps
                .filter((other) => other.key !== row.key)
                .map((other) => other.categoryId),
            );
            return (
              <CapField
                key={row.key}
                row={row}
                options={options.map((option) => ({
                  ...option,
                  disabled: usedElsewhere.has(option.value),
                }))}
                categoryLabel={nameOf(row.categoryId)}
                errors={errors?.[row.key]}
                onChange={(patch) => updateRow(row.key, patch)}
                onRemove={() =>
                  onChange(caps.filter((other) => other.key !== row.key))
                }
              />
            );
          })}
        </ul>
      ) : (
        <p className="px-1 text-sm text-on-surface-variant">{tf('noCaps')}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus aria-hidden /> {tf('addCap')}
        </Button>
        {caps.length > 0 ? (
          <span className="text-xs text-on-surface-variant tabular-nums">
            {tf('capsSum', { amount: sum })}
          </span>
        ) : null}
      </div>
      <p className="px-1 text-xs text-on-surface-variant">{tf('capsHint')}</p>
    </fieldset>
  );
}
