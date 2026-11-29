import * as React from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  CreditCardCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '../../lib/utils';

type TransferStatus = 'completed' | 'pending' | 'inProcess' | 'cancelled';

const STATUS_COLOR: Record<TransferStatus, string> = {
  completed: 'text-income',
  pending: 'text-on-surface-variant',
  inProcess: 'text-on-surface-variant',
  cancelled: 'text-on-surface-variant',
};

/** One side of the transfer: the money leaving one account or entering the other. */
interface TransferSide {
  id: string;
  /** "Sale de BBVA Débito" / "Entra a Nu". */
  label: string;
  /** The movement's own name, shown when it differs from the label. */
  title?: string | null;
  amount: string;
  income?: boolean;
}

interface TransferGroupCardProps extends Omit<
  React.ComponentProps<'div'>,
  'title'
> {
  title: string;
  /** "BBVA Débito → Nu". */
  route: string;
  amount: string;
  status: TransferStatus;
  statusLabel: string;
  /** A credit card payment (card icon instead of the arrows). */
  cardPayment?: boolean;
  out: TransferSide;
  in: TransferSide;
  /** Compact mode: no rows for each side, only the route under the title. */
  compact?: boolean;
  onOpenSide: (id: string) => void;
  onDelete?: () => void;
  deleting?: boolean;
  deleteLabel?: string;
  sidesLabel?: string;
  openSideLabel?: (name: string) => string;
}

/**
 * Both sides of a transfer as one movement: what moved and from which
 * account to which, with each side below as a sub-movement that opens its
 * own detail. In compact mode the sides aren't listed and the card opens
 * the side the money left.
 */
function TransferGroupCard({
  title,
  route,
  amount,
  status,
  statusLabel,
  cardPayment,
  out,
  in: inbound,
  compact = false,
  onOpenSide,
  onDelete,
  deleting,
  deleteLabel = 'Delete transfer',
  sidesLabel = 'Transfer sides',
  openSideLabel = (name) => `Open ${name}`,
  className,
  ...props
}: TransferGroupCardProps) {
  const StatusIcon = cardPayment ? CreditCardCheck : ArrowLeftRight;
  const summary = (
    <>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-chip bg-track">
        <StatusIcon
          aria-hidden
          className="size-[22px] text-on-surface-variant"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-on-background">
          {title}
        </span>
        <span className="mt-0.5 block truncate text-xs text-on-surface-variant">
          {route}
        </span>
      </span>
      <span className="ml-2 flex shrink-0 flex-col items-end">
        <span className="text-sm font-bold text-on-background">{amount}</span>
        <span className={cn('mt-0.5 text-[11px]', STATUS_COLOR[status])}>
          {statusLabel}
        </span>
      </span>
    </>
  );

  return (
    <div
      role="group"
      aria-label={`${title}: ${route}`}
      className={cn(
        'flex flex-col rounded-2xl border border-outline bg-tone-transfer',
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          'flex min-h-11 items-center gap-3 p-4',
          compact ? 'pr-2' : 'pb-2',
        )}
      >
        {compact ? (
          <button
            type="button"
            onClick={() => onOpenSide(out.id)}
            aria-label={openSideLabel(title)}
            className="-m-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left outline-none transition-colors hover:bg-on-background/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {summary}
          </button>
        ) : (
          summary
        )}
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            aria-label={deleteLabel}
            title={deleteLabel}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-on-surface-variant outline-none transition-colors hover:bg-expense/10 hover:text-expense focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <Trash2 aria-hidden className="size-4" />
          </button>
        ) : null}
      </div>
      {compact ? null : (
        <ul
          aria-label={sidesLabel}
          className="relative ml-10 flex flex-col pr-2 pb-2 before:absolute before:top-0 before:bottom-5 before:left-0 before:w-px before:bg-outline"
        >
          <SideRow
            icon={ArrowUpRight}
            side={out}
            onOpen={onOpenSide}
            openLabel={openSideLabel}
          />
          <SideRow
            icon={ArrowDownLeft}
            side={inbound}
            onOpen={onOpenSide}
            openLabel={openSideLabel}
          />
        </ul>
      )}
    </div>
  );
}

function SideRow({
  icon: Icon,
  side,
  onOpen,
  openLabel,
}: {
  icon: LucideIcon;
  side: TransferSide;
  onOpen: (id: string) => void;
  openLabel: (name: string) => string;
}) {
  return (
    <li className="relative pl-4 before:absolute before:top-1/2 before:left-0 before:h-px before:w-3 before:bg-outline">
      <button
        type="button"
        onClick={() => onOpen(side.id)}
        aria-label={openLabel(side.label)}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-left outline-none transition-colors hover:bg-on-background/5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Icon aria-hidden className="size-4 shrink-0 text-on-surface-variant" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] text-on-background">
            {side.label}
          </span>
          {side.title && side.title !== side.label ? (
            <span className="truncate text-[11px] text-on-surface-variant">
              {side.title}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            'shrink-0 text-[13px] font-medium tabular-nums',
            side.income ? 'text-income' : 'text-on-surface-variant',
          )}
        >
          {side.amount}
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-on-surface-variant"
        />
      </button>
    </li>
  );
}

export {
  TransferGroupCard,
  type TransferGroupCardProps,
  type TransferSide,
  type TransferStatus,
};
