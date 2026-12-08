import {
  CalendarClock,
  HandCoins,
  Repeat,
  type LucideIcon,
} from 'lucide-react';

import type { CardLink, CardLinkKind } from './types';

const LINK_ICONS: Record<CardLinkKind, LucideIcon> = {
  recurring: Repeat,
  loan: HandCoins,
  installments: CalendarClock,
};

/**
 * What the movement pays ("Recurrente", "Préstamo", "Meses"), as a chip as
 * tall as the card's second line, so the card keeps its height.
 */
export function LinkChip({ link }: { link: CardLink }) {
  const Icon = LINK_ICONS[link.kind];
  return (
    <span
      data-slot="transaction-card-link"
      className="inline-flex h-4 shrink-0 items-center gap-0.5 rounded-full border border-outline bg-surface px-1.5 text-[10px] leading-none font-medium text-on-surface-variant"
    >
      <Icon aria-hidden className="size-2.5" />
      {link.label}
    </span>
  );
}
