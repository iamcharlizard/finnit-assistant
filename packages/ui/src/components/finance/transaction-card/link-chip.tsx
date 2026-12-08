import {
  CalendarClock,
  HandCoins,
  Repeat,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '../../../lib/utils';

import type { CardLink, CardLinkKind } from './types';

const LINK_ICONS: Record<CardLinkKind, LucideIcon> = {
  recurring: Repeat,
  loan: HandCoins,
  installments: CalendarClock,
};

/** One hue per kind (tinted background, border and icon; the text stays readable). */
const LINK_COLOR: Record<CardLinkKind, { chip: string; icon: string }> = {
  recurring: {
    chip: 'border-violet-ink/30 bg-violet-ink/12',
    icon: 'text-violet-ink',
  },
  loan: { chip: 'border-tertiary/30 bg-tertiary/12', icon: 'text-tertiary' },
  installments: {
    chip: 'border-(--chart-2)/30 bg-(--chart-2)/12',
    icon: 'text-(--chart-2)',
  },
};

/**
 * What the movement pays ("Recurrente", "Préstamo", "Meses"), in its own
 * color, on a line under the category (the card trims its padding so its
 * height stays the same).
 */
export function LinkChip({ link }: { link: CardLink }) {
  const Icon = LINK_ICONS[link.kind];
  return (
    <span
      data-slot="transaction-card-link"
      className={cn(
        'inline-flex h-4 shrink-0 items-center gap-0.5 rounded-full border px-1.5 text-[10px] leading-none font-medium text-on-background',
        LINK_COLOR[link.kind].chip,
      )}
    >
      <Icon
        aria-hidden
        className={cn('size-2.5', LINK_COLOR[link.kind].icon)}
      />
      {link.label}
    </span>
  );
}
