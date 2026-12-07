'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';
import { DataTable, type ColumnDef } from '@finnit/ui/components/ui/data-table';
import { Progress } from '@finnit/ui/components/ui/progress';

import { useTableLabels } from '@/components/use-table-labels';
import type {
  ScheduleRow,
  ScheduleRowStatus,
} from '@finnit/core/debts/detail-view';
import { ScheduleRowActions } from './schedule-row-actions';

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
  onReopen,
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
  /** Personal loans: reopens a paid payment, moving its money. */
  onReopen?: (itemId: string) => void;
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
              <Progress
                value={(row.original.paidAmount / row.original.amount) * 100}
                aria-label={row.original.partialLabel}
                className="mt-1 w-24"
              />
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
          <ScheduleRowActions
            row={row.original}
            onPay={onPay}
            onReschedule={onReschedule}
            onLinkExpense={onLinkExpense}
            onUnlink={onUnlink}
            onOpenMovement={onOpenMovement}
            onEditInstallment={onEditInstallment}
            onParts={onParts}
            onReopen={onReopen}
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
    onReopen,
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
