'use client';

import { Check } from 'lucide-react';

import { cn } from '../../lib/utils';

/**
 * One choice of a list the user picks a single item from: a round check, a
 * title and a line of detail. Put several inside an element with
 * `role="radiogroup"`.
 */
function RadioOption({
  selected,
  title,
  meta,
  onSelect,
}: {
  selected: boolean;
  title: string;
  /** The detail line under the title (empty for none). */
  meta: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-xl border p-3 text-left transition-colors',
        selected ? 'border-brand bg-brand/5' : 'border-outline hover:bg-track',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full border',
          selected
            ? 'border-brand bg-brand text-brand-foreground'
            : 'border-outline',
        )}
      >
        {selected ? <Check className="size-3.5" /> : null}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium text-on-background">
          {title}
        </span>
        <span className="text-xs text-on-surface-variant">{meta}</span>
      </span>
    </button>
  );
}

export { RadioOption };
