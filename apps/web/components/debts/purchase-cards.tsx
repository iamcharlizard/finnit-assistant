'use client';

import { useTranslations } from 'next-intl';
import { ListTree, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';
import { Progress } from '@finnit/ui/components/ui/progress';

import type { ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import type { LentRow } from '@finnit/core/debts/detail-view';

/**
 * Each purchase (or amount) of a loan as a card, like the debts': what it
 * cost and what is repaid, its payments paid, a warning when they don't
 * add up to its total, and a "⋮" (see its payments, edit, delete).
 */
export function PurchaseCards({
  rows,
  schedules,
  personal,
  busy,
  onPayments,
  onEdit,
  onDelete,
}: {
  rows: LentRow[];
  /** Each purchase's payments, by its id (those paid in installments). */
  schedules: Map<string, ChargeScheduleView>;
  personal: boolean;
  busy: string | null;
  onPayments: (chargeId: string) => void;
  onEdit: (chargeId: string) => void;
  onDelete: (chargeId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  const tc = useTranslations('debts.chargeSchedule');
  return (
    <ul className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
      {rows.map((row) => {
        const chargeId = row.chargeId;
        const schedule = chargeId ? schedules.get(chargeId) : undefined;
        const paid = schedule
          ? schedule.rows.filter(
              (r) => r.status === 'paid' || r.status === 'historical',
            ).length
          : 0;
        const percent =
          schedule && schedule.rows.length > 0
            ? Math.round((paid / schedule.rows.length) * 100)
            : 0;
        const facts = [
          row.dateLabel,
          row.method,
          row.purpose,
          row.installments
            ? td('lent.installments', { count: row.installments })
            : null,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <li
            key={row.key}
            className="flex flex-col gap-3 rounded-card border border-outline bg-surface p-4"
          >
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3 className="text-base font-bold text-on-background">
                  {row.description}
                </h3>
                <p className="text-xs text-on-surface-variant">{facts}</p>
                {schedule?.mismatch ? (
                  <Badge variant="expense" className="mt-1 self-start">
                    {tc(
                      schedule.mismatch.difference > 0
                        ? 'mismatchMore'
                        : 'mismatchLess',
                      { amount: schedule.mismatch.differenceLabel },
                    )}
                  </Badge>
                ) : null}
              </div>
              {chargeId ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={busy === chargeId}
                      aria-label={tc('actions.more', { name: row.description })}
                      className="-mt-2 -mr-2"
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {schedule ? (
                      <DropdownMenuItem onSelect={() => onPayments(chargeId)}>
                        <ListTree aria-hidden /> {tc('actions.viewPayments')}
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem onSelect={() => onEdit(chargeId)}>
                      <Pencil aria-hidden /> {tc('actions.edit')}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => onDelete(chargeId)}
                      className="text-expense [&_svg]:text-expense"
                    >
                      <Trash2 aria-hidden /> {tc('actions.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-on-surface-variant">
                  {td(personal ? 'lent.amountPersonal' : 'lent.amountPurchase')}
                </p>
                <p className="text-xl font-bold tabular-nums">{row.amount}</p>
              </div>
              {row.total ? (
                <div className="text-right">
                  <p className="text-xs text-on-surface-variant">
                    {tc('total')}
                  </p>
                  <p className="text-sm font-medium tabular-nums">
                    {row.total}
                  </p>
                </div>
              ) : null}
            </div>
            {schedule && schedule.rows.length > 0 ? (
              <div className="flex flex-col gap-1 border-t border-outline pt-2">
                <Progress
                  value={percent}
                  aria-label={schedule.progressLabel}
                  indicatorColor="var(--income)"
                />
                <p className="text-xs text-on-surface-variant">
                  {schedule.progressLabel}
                </p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
