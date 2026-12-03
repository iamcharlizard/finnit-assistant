'use client';

import * as React from 'react';

import { Checkbox } from './checkbox';

/**
 * A checkbox with its label as one row of a list (the whole row's text is
 * clickable). `indeterminate` shows a mixed state; checking it checks all.
 */
function CheckboxRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean | 'indeterminate';
  onChange: (on: boolean) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex min-h-10 items-center gap-3 rounded-lg px-1 hover:bg-accent">
      <Checkbox
        id={id}
        checked={checked}
        // A mixed row checks everything it stands for.
        onCheckedChange={() => onChange(checked !== true)}
      />
      <label
        htmlFor={id}
        className="min-w-0 flex-1 cursor-pointer truncate py-2 text-sm text-on-background"
      >
        {label}
      </label>
    </div>
  );
}

export { CheckboxRow };
