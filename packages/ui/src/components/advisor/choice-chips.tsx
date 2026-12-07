import * as React from 'react';
import { Check } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

interface ChoiceChipsProps {
  options: { id: string; label: string }[];
  selected: string[];
  /** Several options at once (then `onSubmit` sends them). */
  multi?: boolean;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  /** Multi-choice: the button that sends the selection. */
  submitLabel?: string;
  onSubmit?: () => void;
  /** Accessible name of the group (the question). */
  label?: string;
}

/**
 * Fixed answers to a question as chips. Single choice: tapping one is the
 * answer (`onChange([id])`). Multi choice: chips toggle and the submit
 * button sends them.
 */
function ChoiceChips({
  options,
  selected,
  multi = false,
  disabled = false,
  onChange,
  submitLabel = 'Send',
  onSubmit,
  label,
}: ChoiceChipsProps) {
  const toggle = (id: string) => {
    if (!multi) return onChange([id]);
    onChange(
      selected.includes(id)
        ? selected.filter((x) => x !== id)
        : [...selected, id],
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = selected.includes(option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => toggle(option.id)}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-chip border px-3.5 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                on
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-outline bg-surface text-on-background hover:bg-accent',
                disabled && !on && 'opacity-50',
                disabled && 'cursor-default',
              )}
            >
              {on ? <Check aria-hidden className="size-3.5" /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
      {multi && onSubmit && !disabled ? (
        <Button
          size="sm"
          className="self-start"
          disabled={selected.length === 0}
          onClick={onSubmit}
        >
          {submitLabel}
        </Button>
      ) : null}
    </div>
  );
}

export { ChoiceChips, type ChoiceChipsProps };
