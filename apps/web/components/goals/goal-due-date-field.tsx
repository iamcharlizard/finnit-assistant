'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DatePicker } from '@finnit/ui/components/ui/date-picker';

/**
 * The goal dialog's optional due date: a date picker with "clear" once a day
 * is picked, or a hint while there is none.
 */
export function GoalDueDateField({
  value,
  min,
  error,
  onChange,
}: {
  /** `YYYY-MM-DD`, or '' for none. */
  value: string;
  min: string;
  error?: string;
  onChange: (day: string) => void;
}) {
  const tf = useTranslations('goals.form');
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-1">
      <DatePicker
        label={tf('dueDate')}
        value={value || undefined}
        onChange={(day) => onChange(day ?? '')}
        min={min}
        locale={locale}
        placeholder={tf('dueDatePlaceholder')}
        error={error}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          className="self-start px-1 text-xs font-medium text-income hover:underline"
        >
          {tf('clearDueDate')}
        </button>
      ) : (
        <p className="px-1 text-xs text-on-surface-variant">
          {tf('dueDateHint')}
        </p>
      )}
    </div>
  );
}
