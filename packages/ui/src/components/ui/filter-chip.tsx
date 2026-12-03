'use client';

import { X } from 'lucide-react';

/** A filter in use, with a button that removes it. */
function FilterChip({
  label,
  removeLabel,
  onRemove,
}: {
  label: string;
  /** The remove button's accessible name (e.g. "Quitar Cuentas: BBVA"). */
  removeLabel: string;
  onRemove: () => void;
}) {
  return (
    <span className="flex max-w-full items-center gap-1 rounded-full border border-brand/30 bg-brand/10 py-1 pr-1 pl-3 text-xs font-medium text-brand-ink">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="flex size-6 shrink-0 items-center justify-center rounded-full outline-none hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}

export { FilterChip };
