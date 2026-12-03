import type * as React from 'react';

interface StatFigureProps {
  label: string;
  value: string;
  /** E.g. an InfoHint next to the label. */
  hint?: React.ReactNode;
}

/** A big figure with its small label above (and optional help). */
function StatFigure({
  label,
  value,
  hint,
}: StatFigureProps): React.ReactElement {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1 text-xs text-on-surface-variant">
        {label}
        {hint}
      </span>
      <span className="text-2xl font-bold text-on-background tabular-nums">
        {value}
      </span>
    </div>
  );
}

export { StatFigure, type StatFigureProps };
