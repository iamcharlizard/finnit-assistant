'use client';

import * as React from 'react';
import { Loader2, Lock, Pencil } from 'lucide-react';

import { cn } from '../../../lib/utils';
import type { TransactionCardRename } from './types';
import type { InlineRename } from './use-inline-rename';

/**
 * The card's name: the text (with a lock when private and the pencil on
 * hover) or, while renaming, the field with its spinner.
 */
export function CardName({
  merchant,
  isPrivate,
  privateLabel,
  rename,
  state,
}: {
  merchant: string;
  isPrivate?: boolean;
  privateLabel: string;
  rename?: TransactionCardRename;
  state: InlineRename;
}) {
  if (state.editing && rename) {
    return (
      <span className="pointer-events-auto flex items-center gap-2">
        <input
          ref={state.inputRef}
          value={state.draft}
          maxLength={rename.maxLength}
          aria-label={rename.inputLabel}
          aria-invalid={state.failed || undefined}
          disabled={state.saving}
          onChange={(event) => state.change(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void state.commit();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              state.cancel();
            }
          }}
          onBlur={() => void state.commit()}
          className={cn(
            'min-w-0 flex-1 rounded-lg border bg-background px-2 py-1 text-sm font-medium text-on-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
            state.failed ? 'border-expense' : 'border-outline',
          )}
        />
        {state.saving ? (
          <Loader2
            aria-hidden
            className="size-4 shrink-0 animate-spin text-on-surface-variant"
          />
        ) : null}
      </span>
    );
  }
  return (
    <span className="group/name flex min-w-0 items-center gap-1 text-sm font-medium text-on-background">
      {isPrivate ? (
        <Lock
          role="img"
          aria-label={privateLabel}
          className="size-3.5 shrink-0 text-on-surface-variant"
        />
      ) : null}
      <span className="truncate">{merchant}</span>
      {rename ? (
        <button
          ref={state.pencilRef}
          type="button"
          onClick={state.startEditing}
          aria-label={rename.editLabel}
          title={rename.editLabel}
          className="pointer-events-auto flex size-7 shrink-0 items-center justify-center rounded-full text-on-surface-variant opacity-0 outline-none transition-opacity hover:bg-track hover:text-on-background focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 group-hover/name:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Pencil aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </span>
  );
}
