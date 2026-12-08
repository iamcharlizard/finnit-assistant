'use client';

import * as React from 'react';
import type { LucideIcon } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Checkbox } from '../ui/checkbox';
import { CardName } from './transaction-card/card-name';
import { LinkChip } from './transaction-card/link-chip';
import {
  AMOUNT_COLOR,
  CARD_BG,
  ICON_BG,
  STATUS_COLOR,
  type CardLink,
  type CardLinkKind,
  type CardStatusVariant,
  type CardTone,
  type CardVariant,
  type TransactionCardRename,
} from './transaction-card/types';
import { useInlineRename } from './transaction-card/use-inline-rename';

interface TransactionCardProps {
  merchant: string;
  category: string;
  time: string;
  amount: string;
  icon: LucideIcon;
  variant: CardVariant;
  /**
   * What it pays (a recurring payment, a loan, a purchase in installments):
   * a small chip at the start of the second line; the card keeps its height.
   */
  link?: CardLink;
  /** Small text under the amount (e.g. "Completado"). */
  status?: { label: string; variant: CardStatusVariant };
  /** Opens the movement (the whole card is the target). */
  onOpen?: () => void;
  /** Accessible name of the card's open action. */
  openLabel?: string;
  isPrivate?: boolean;
  privateLabel?: string;
  /** A leading checkbox (bulk actions); it doesn't open the card. */
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (checked: boolean) => void;
  selectLabel?: string;
  /** A pencil next to the name (on hover) edits it right in the card. */
  rename?: TransactionCardRename;
  /**
   * Opens the name field from outside (e.g. a context menu's "Renombrar"):
   * each new value above 0 starts editing.
   */
  renameRequest?: number;
  /** Inside the card, under the row (e.g. a category suggestion). */
  footer?: React.ReactNode;
  /**
   * What kind of movement it is, as a soft card background: money in
   * (green), money out (red) or between own accounts (blue). None: plain.
   */
  tone?: CardTone;
  className?: string;
}

/**
 * A movement as a card: icon, name, category and time, amount (and status).
 * The whole card opens the movement (a stretched button under the content),
 * while the checkbox, the name's pencil and the footer (e.g. a suggestion's
 * ✓ ✕) sit above it and do their own thing, so no control is nested in
 * another. The pencil shows on hover (always on touch screens and on focus)
 * and turns the name into a field: Enter or leaving saves, Escape cancels.
 */
function TransactionCard({
  merchant,
  category,
  time,
  amount,
  icon: Icon,
  variant,
  link,
  status,
  onOpen,
  openLabel,
  isPrivate,
  privateLabel = 'Private',
  selectable,
  selected = false,
  onSelectedChange,
  selectLabel,
  rename,
  renameRequest = 0,
  footer,
  tone,
  className,
}: TransactionCardProps) {
  const nameState = useInlineRename(rename, merchant, renameRequest);

  return (
    <div
      data-slot="transaction-card"
      data-selected={selected || undefined}
      className={cn(
        'group/card relative flex flex-col rounded-2xl border border-outline transition-[background-color,box-shadow,filter] data-[selected]:ring-2 data-[selected]:ring-ring/60',
        // Hover: a toned card darkens a little (lightens in dark mode), keeping
        // its color; a plain one greys.
        tone
          ? cn(
              CARD_BG[tone],
              'has-[[data-card-open]:hover]:brightness-[0.96] dark:has-[[data-card-open]:hover]:brightness-125',
            )
          : 'bg-surface has-[[data-card-open]:hover]:bg-accent',
        className,
      )}
    >
      {onOpen ? (
        <button
          type="button"
          data-card-open
          onClick={onOpen}
          aria-label={openLabel ?? merchant}
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      ) : null}

      <div
        className={cn(
          'pointer-events-none relative flex min-h-11 items-center gap-3 px-4',
          // The chip is a third line: less padding keeps the card's height.
          link ? 'py-3' : 'py-4',
        )}
      >
        {selectable ? (
          // The label widens the checkbox hit area to 44px.
          <label className="pointer-events-auto -my-2 -ml-2 flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
            <Checkbox
              checked={selected}
              onCheckedChange={(checked) =>
                onSelectedChange?.(checked === true)
              }
              aria-label={selectLabel ?? `Select ${merchant}`}
            />
          </label>
        ) : null}
        <span
          className={cn(
            'flex size-12 shrink-0 items-center justify-center rounded-chip',
            ICON_BG[variant],
          )}
        >
          <Icon aria-hidden className="size-[22px] text-on-surface-variant" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <CardName
            merchant={merchant}
            isPrivate={isPrivate}
            privateLabel={privateLabel}
            rename={rename}
            state={nameState}
          />
          <span className="mt-0.5 min-w-0 truncate text-xs text-on-surface-variant">
            {category} · {time}
          </span>
          {link ? (
            <span className="mt-0.5 flex">
              <LinkChip link={link} />
            </span>
          ) : null}
        </span>
        <span className="ml-2 flex shrink-0 flex-col items-end">
          <span
            className={cn(
              'text-sm font-bold',
              AMOUNT_COLOR[variant],
              // Cancelled by the bank: shown, but it counts nowhere.
              status?.variant === 'cancelada' && 'line-through opacity-60',
            )}
          >
            {amount}
          </span>
          {status ? (
            <span
              className={cn('mt-0.5 text-[11px]', STATUS_COLOR[status.variant])}
            >
              {status.label}
            </span>
          ) : null}
        </span>
      </div>

      {footer ? (
        <div
          className={cn(
            'pointer-events-none relative -mt-2 px-4 pb-3 [&>*]:pointer-events-auto',
            // Lines up with the name (checkbox + icon before it).
            selectable ? 'pl-[7.25rem]' : 'pl-20',
          )}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
}

export {
  TransactionCard,
  type CardLink,
  type CardLinkKind,
  type CardTone,
  type TransactionCardProps,
  type TransactionCardRename,
  type CardVariant,
  type CardStatusVariant,
};
