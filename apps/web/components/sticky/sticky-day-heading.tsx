import * as React from 'react';

import { LabelSm } from '@finnit/ui/components/ui/typography';

/**
 * A day's title over its movements ("Lunes, 16 de noviembre"): it sticks
 * under the screen's toolbar (`--sticky-day-top`, see useStickyTops) while
 * that day's movements are on screen, and the next day's pushes it away.
 * Render it as the first child of the day's `<section>`; `children` go on
 * its right (e.g. the day's net).
 */
export function StickyDayHeading({
  heading,
  as = 'h2',
  children,
}: {
  heading: string;
  as?: 'h2' | 'h3';
  children?: React.ReactNode;
}) {
  return (
    <div className="glass sticky top-[var(--sticky-day-top,12rem)] z-10 mb-3 flex items-baseline justify-between gap-3 rounded-full border border-glass-border bg-glass px-4 py-2 shadow-elevation">
      <LabelSm as={as} className="block">
        {heading}
      </LabelSm>
      {children}
    </div>
  );
}
