'use client';

import { useTranslations } from 'next-intl';

import { Label } from '@finnit/ui/components/ui/label';
import { Switch } from '@finnit/ui/components/ui/switch';

/**
 * "Excluir de los totales" in the category dialog. Under a main category
 * left out of the totals (`inherited`), it shows on and can't be changed.
 */
export function ExcludeFromTotalsField({
  checked,
  inherited,
  onChange,
}: {
  checked: boolean;
  inherited: boolean;
  onChange: (checked: boolean) => void;
}) {
  const tf = useTranslations('categories.form');
  return (
    <div className="flex items-start justify-between gap-4 rounded-2xl border border-outline px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <Label htmlFor="category-exclude-from-totals">
          {tf('excludeFromTotals')}
        </Label>
        <p className="text-xs text-on-surface-variant">
          {inherited
            ? tf('excludeFromTotalsInherited')
            : tf('excludeFromTotalsHint')}
        </p>
      </div>
      <Switch
        id="category-exclude-from-totals"
        checked={inherited || checked}
        disabled={inherited}
        onCheckedChange={onChange}
      />
    </div>
  );
}
