import * as React from 'react';

import { cn } from '../../../lib/utils';
import type { CardStyle } from './card-styles';

/** A caption and its value at the card's bottom (holder, expiry, balance). */
export function CardField({
  label,
  value,
  s,
}: {
  label: string;
  value: string;
  s: CardStyle;
}) {
  return (
    <span className="flex flex-col">
      <span className={cn('text-[9px] uppercase tracking-wider', s.label)}>
        {label}
      </span>
      <span className={cn('text-[13px] font-medium', s.value)}>{value}</span>
    </span>
  );
}

/** The two overlapping circles in the bottom corner. */
export function CardCircles({ circles }: { circles: [string, string] }) {
  return (
    <span aria-hidden className="flex items-center">
      <span
        className="z-[1] size-[22px] rounded-full"
        style={{ backgroundColor: circles[0] }}
      />
      <span
        className="-ml-2 size-[22px] rounded-full"
        style={{ backgroundColor: circles[1] }}
      />
    </span>
  );
}
