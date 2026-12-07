import * as React from 'react';

import { cn } from '../../lib/utils';
import { TONE_TEXT, type Tone } from './tone';

interface KpiItem {
  label: string;
  value: string;
  tone?: Tone;
  /** A short line under the figure ("de $40,000"). */
  hint?: string;
}

interface KpiRowProps {
  items: KpiItem[];
  className?: string;
}

/**
 * A few headline figures side by side: two per row in a narrow column,
 * three or four when there is room (container queries, so it follows the
 * chat column, not the window).
 */
function KpiRow({ items, className }: KpiRowProps) {
  const wide = items.length >= 4 ? '@xl:grid-cols-4' : '@xl:grid-cols-3';
  return (
    <div className={cn('@container', className)}>
      <dl
        className={cn(
          'grid grid-cols-2 gap-2',
          items.length >= 3 && '@md:grid-cols-3',
          items.length >= 3 && wide,
        )}
      >
        {items.map((item, i) => (
          <div
            key={`${item.label}-${i}`}
            className="flex min-w-0 flex-col gap-0.5 rounded-input border border-outline bg-background/40 px-3 py-2.5"
          >
            <dt className="truncate text-[11px] font-medium text-on-surface-variant">
              {item.label}
            </dt>
            <dd
              className={cn(
                'truncate text-base leading-6 font-bold tabular-nums',
                TONE_TEXT[item.tone ?? 'neutral'],
              )}
            >
              {item.value}
            </dd>
            {item.hint ? (
              <dd className="text-[11px] leading-4 text-on-surface-variant">
                {item.hint}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </div>
  );
}

export { KpiRow, type KpiRowProps, type KpiItem };
