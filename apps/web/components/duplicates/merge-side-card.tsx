import { cn } from '@finnit/ui/lib/utils';

import type { MergeSide } from '@finnit/core/duplicates/view';

/** One of the two records being merged: the one that stays or goes. */
export function MergeSideCard({
  side,
  label,
  tone,
}: {
  side: MergeSide;
  label: string;
  tone: 'keep' | 'drop';
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1 rounded-xl border p-3',
        tone === 'keep'
          ? 'border-income/40 bg-income/5'
          : 'border-outline bg-track/60',
      )}
    >
      <span
        className={cn(
          'text-[11px] font-semibold tracking-widest uppercase',
          tone === 'keep' ? 'text-income' : 'text-on-surface-variant',
        )}
      >
        {label}
      </span>
      <span className="truncate text-sm font-medium text-on-background">
        {side.title}
      </span>
      <span className="text-sm font-semibold text-on-background tabular-nums">
        {side.amount}
      </span>
      <span className="truncate text-xs text-on-surface-variant">
        {[side.date, side.origin, side.category].join(' · ')}
      </span>
    </div>
  );
}
