import type * as React from 'react';

interface LegendRowProps {
  /** The swatch, e.g. `var(--income)`. */
  color: string;
  label: string;
  value: string;
  /** E.g. an InfoHint next to the label. */
  hint?: React.ReactNode;
}

/** One chart legend line inside a `<dl>`: swatch, label and its amount. */
function LegendRow({
  color,
  label,
  value,
  hint,
}: LegendRowProps): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-on-surface-variant">
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-full border border-outline"
          style={{ background: color }}
        />
        {label}
        {hint}
      </dt>
      <dd className="font-medium text-on-background tabular-nums">{value}</dd>
    </div>
  );
}

export { LegendRow, type LegendRowProps };
