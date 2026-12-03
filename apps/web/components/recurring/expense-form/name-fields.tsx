'use client';

import { useTranslations } from 'next-intl';

import { Input } from '@finnit/ui/components/ui/input';

import { useLocalizer } from '@/lib/i18n/client';
import { NAME_MAX } from '@finnit/core/recurring/form';
import { RECURRING_KINDS } from '@finnit/core/recurring/types';

import { SelectField } from '../select-field';
import type { ExpenseFieldsProps } from './field-props';

/** The payment's name and kind. */
export function NameFields({
  form,
  errors,
  update,
  errorText,
}: ExpenseFieldsProps) {
  const { t } = useLocalizer();
  const tf = useTranslations('recurring.form');
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input
        label={tf('name')}
        value={form.name}
        maxLength={NAME_MAX}
        autoComplete="off"
        placeholder={tf('namePlaceholder')}
        onChange={(e) => update({ name: e.target.value })}
        error={errorText(errors.name)}
      />
      <SelectField
        label={tf('kind')}
        value={form.kind}
        options={RECURRING_KINDS.map((kind) => ({
          value: kind,
          label: t(`finance.recurringKinds.${kind}`),
        }))}
        onChange={(kind) => update({ kind })}
      />
    </div>
  );
}
