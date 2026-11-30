'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Banknote,
  CalendarClock,
  Link2,
  ListTree,
  MoreHorizontal,
  Pencil,
  Receipt,
  Unlink,
} from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';

import { useTableLabels } from '@/components/use-table-labels';
import type {
  ScheduleRow,
  ScheduleRowStatus,
} from '@finnit/core/debts/detail-view';

const STATUS_BADGE: Record<
  ScheduleRowStatus,
  'income' | 'muted' | 'expense' | 'outline' | 'highlight'
> = {
  paid: 'income',
  historical: 'muted',
  upcoming: 'outline',
  overdue: 'expense',
  skipped: 'muted',
  projected: 'highlight',
};

const right = { align: 'right' } as const;
const dash = (label: string | null) => label ?? '—';

/**
 * Every payment of the loan (paid, open and projected): amount and, for
 * loans given by their rate, how much is principal, interest, VAT and fee,
 * with the balance left. Five per page by default; sortable by number
 * and date. Each row's "⋮" pays an open payment, shows what it covers
 * (each purchase's installment), moves it, links an expense to one paid
 * without a movement, and opens or unlinks the expense that paid it.
 */
export function LoanAmortizationTable({
  rows,
  hasBreakdown,
  hasFees,
  onPay,
  onReschedule,
  onLinkExpense,
  onUnlink,
  onOpenMovement,
  onEditInstallment,
  onParts,
}: {
  rows: ScheduleRow[];
  hasBreakdown: boolean;
  hasFees: boolean;
  onPay: (row: ScheduleRow) => void;
  /** Moves an open payment to another day. */
  onReschedule: (row: ScheduleRow) => void;
  /** A payment paid without a movement takes an existing expense. */
  onLinkExpense: (row: ScheduleRow) => void;
  /** Takes the expense off a payment. */
  onUnlink: (row: ScheduleRow) => void;
  onOpenMovement: (transactionId: string) => void;
  /** Card purchases: changes an installment's day and amount. */
  onEditInstallment?: (row: ScheduleRow) => void;
  /** What a payment covers (its purchases' installments, each editable). */
  onParts: (row: ScheduleRow) => void;
}) {
  const td = useTranslations('debts.detail');
  const labels = useTableLabels();

  const columns = React.useMemo<ColumnDef<ScheduleRow>[]>(() => {
    const breakdown: ColumnDef<ScheduleRow>[] = hasBreakdown
      ? [
          {
            id: 'principal',
            header: td('columns.principal'),
            cell: ({ row }) => dash(row.original.principalLabel),
            meta: right,
          },
          {
            id: 'interest',
            header: td('columns.interest'),
            cell: ({ row }) => dash(row.original.interestLabel),
            meta: right,
          },
          {
            id: 'vat',
            header: td('columns.vat'),
            cell: ({ row }) => dash(row.original.vatLabel),
            meta: right,
          },
        ]
      : [];
    const fee: ColumnDef<ScheduleRow>[] = hasFees
      ? [
          {
            id: 'fee',
            header: td('columns.fee'),
            cell: ({ row }) => dash(row.original.feeLabel),
            meta: right,
          },
        ]
      : [];
    return [
      {
        accessorKey: 'number',
        header: td('columns.number'),
        enableSorting: true,
        meta: { ...right, cellClassName: 'text-on-surface-variant' },
      },
      {
        accessorKey: 'dueDate',
        header: td('columns.date'),
        enableSorting: true,
        sortingFn: 'text',
        cell: ({ row }) =>
          row.original.originalDateLabel ? (
            <span className="flex flex-col leading-tight">
              <span>{row.original.dateLabel}</span>
              <span className="text-xs text-on-surface-variant">
                {td('movedFrom', { date: row.original.originalDateLabel })}
              </span>
            </span>
          ) : (
            row.original.dateLabel
          ),
        meta: { cellClassName: 'whitespace-nowrap' },
      },
      {
        id: 'amount',
        header: td('columns.payment'),
        cell: ({ row }) =>
          row.original.partialLabel ? (
            <span className="flex flex-col items-end leading-tight">
              <span>{row.original.amountLabel}</span>
              <span className="text-xs font-normal text-on-surface-variant">
                {row.original.partialLabel}
              </span>
            </span>
          ) : (
            row.original.amountLabel
          ),
        meta: { ...right, cellClassName: 'font-medium' },
      },
      ...breakdown,
      ...fee,
      {
        id: 'balance',
        header: td('columns.balance'),
        cell: ({ row }) => row.original.balanceLabel,
        meta: right,
      },
      {
        id: 'status',
        header: td('columns.status'),
        cell: ({ row }) => (
          <Badge variant={STATUS_BADGE[row.original.status]}>
            {/* A card bills its installments: "cargada", not "pagada". */}
            {td(
              `${onEditInstallment ? 'cardStatus' : 'status'}.${row.original.status}`,
            )}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{td('columns.actions')}</span>,
        cell: ({ row }) => (
          <RowActions
            row={row.original}
            onPay={onPay}
            onReschedule={onReschedule}
            onLinkExpense={onLinkExpense}
            onUnlink={onUnlink}
            onOpenMovement={onOpenMovement}
            onEditInstallment={onEditInstallment}
            onParts={onParts}
          />
        ),
        meta: right,
      },
    ];
  }, [
    hasBreakdown,
    onParts,
    hasFees,
    onPay,
    onReschedule,
    onLinkExpense,
    onUnlink,
    onOpenMovement,
    onEditInstallment,
    td,
  ]);

  if (rows.length === 0) {
    return (
      <p className="px-1 text-sm text-on-surface-variant">
        {td('scheduleEmpty')}
      </p>
    );
  }

  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(row) => row.key}
      // Opens where the next payment is.
      initialRowIndex={Math.max(
        0,
        rows.findIndex(
          (row) => row.status === 'upcoming' || row.status === 'overdue',
        ),
      )}
      labels={labels}
      className="rounded-card border border-outline bg-surface"
    />
  );
}

/**
 * One "⋮" with what can be done with a payment: pay it, see what it covers,
 * edit a card installment, move it, link an expense, open or unlink its
 * movement. Nothing to do: no button.
 */
function RowActions({
  row,
  onPay,
  onReschedule,
  onLinkExpense,
  onUnlink,
  onOpenMovement,
  onEditInstallment,
  onParts,
}: {
  row: ScheduleRow;
  onPay: (row: ScheduleRow) => void;
  onReschedule: (row: ScheduleRow) => void;
  onLinkExpense: (row: ScheduleRow) => void;
  onUnlink: (row: ScheduleRow) => void;
  onOpenMovement: (transactionId: string) => void;
  onEditInstallment?: (row: ScheduleRow) => void;
  onParts: (row: ScheduleRow) => void;
}) {
  const td = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
  const tc = useTranslations('debts.chargeSchedule');
  // A card purchase's installment is billed by the card: it is edited, or
  // linked to its charge, not paid or moved from here.
  const card = Boolean(row.editOccurrenceId);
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
