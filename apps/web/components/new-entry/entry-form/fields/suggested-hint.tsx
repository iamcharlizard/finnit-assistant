'use client';

import { Sparkles } from 'lucide-react';

/** "Sugerida…" under a field the form filled in by itself. */
export function SuggestedHint({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-1 text-xs text-on-surface-variant">
      <Sparkles aria-hidden className="size-3.5 shrink-0 text-violet-ink" />
      {label}
    </p>
  );
}
