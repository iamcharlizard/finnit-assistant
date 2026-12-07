'use client';

import { useTranslations } from 'next-intl';
import {
  Banknote,
  CalendarClock,
  Link2,
  ListTree,
  MoreHorizontal,
  Pencil,
  Receipt,
  RotateCcw,
  Unlink,
} from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';

/** What "Reabrir" reopens on a personal loan's row (core's `reopenItemId`). */
function reopenItemOf(row: ScheduleRow): string | null {
  return row.reopenItemId;
}

/**
 * One "⋮" with what can be done with a payment: pay it, see what it covers,
 * edit a card installment, move it, link an expense, open or unlink its
 * movement, and (personal loans) reopen it. Nothing to do: no button.
 */
export function ScheduleRowActions({
  row,
  onPay,
  onReschedule,
  onLinkExpense,
  onUnlink,
  onOpenMovement,
  onEditInstallment,
  onParts,
  onReopen,
}: {
  row: ScheduleRow;
  onPay: (row: ScheduleRow) => void;
  onReschedule: (row: ScheduleRow) => void;
  onLinkExpense: (row: ScheduleRow) => void;
  onUnlink: (row: ScheduleRow) => void;
  onOpenMovement: (transactionId: string) => void;
  onEditInstallment?: (row: ScheduleRow) => void;
  onParts: (row: ScheduleRow) => void;
  /** Personal loans: "Reabrir pago" of the installment or payment id. */
  onReopen?: (itemId: string) => void;
}) {
  const tr = useTranslations('recurring.actions');
  const td = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
  const tc = useTranslations('debts.chargeSchedule');
  // A card purchase's installment is billed by the card: it is edited, or
  // linked to its charge, not paid or moved from here.
  const card = Boolean(row.editOccurrenceId);
  const reopenId = onReopen ? reopenItemOf(row) : null;
  const items = [
    !card && row.occurrenceId
      ? {
          key: 'pay',
          icon: Banknote,
          label: td('payThis'),
          run: () => onPay(row),
        }
      : null,
    row.parts.length > 0
      ? {
          key: 'parts',
          icon: ListTree,
          label: tc('concepts.action'),
          run: () => onParts(row),
        }
      : null,
    card && onEditInstallment
      ? {
          key: 'edit',
          icon: Pencil,
          label: td('editInstallment.action'),
          run: () => onEditInstallment(row),
        }
      : null,
    !card && row.occurrenceId
      ? {
          key: 'reschedule',
          icon: CalendarClock,
          label: td('reschedule'),
          run: () => onReschedule(row),
        }
      : null,
    row.linkOccurrenceId && !(row.unlinkOccurrenceId && row.transactionId)
      ? {
          key: 'link',
          icon: Link2,
          label: tl('linkPaid'),
          run: () => onLinkExpense(row),
        }
      : null,
    row.unlinkOccurrenceId && row.transactionId
      ? {
          key: 'movement',
          icon: Receipt,
          label: tl('viewMovement'),
          run: () => onOpenMovement(row.transactionId!),
        }
      : null,
    reopenId && onReopen
      ? {
          key: 'reopen',
          icon: RotateCcw,
          label: tr('reopen'),
          run: () => onReopen(reopenId),
        }
      : null,
  ].filter((item) => item !== null);
  const unlink = row.unlinkOccurrenceId && row.transactionId;
  if (items.length === 0 && !unlink) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={td('rowActions', { number: row.number })}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map(({ key, icon: Glyph, label, run }) => (
          <DropdownMenuItem key={key} onSelect={run}>
            <Glyph aria-hidden /> {label}
          </DropdownMenuItem>
        ))}
        {unlink ? (
          <>
            {items.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              onSelect={() => onUnlink(row)}
              className="text-expense [&_svg]:text-expense"
            >
              <Unlink aria-hidden /> {tl('unlink.action')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
