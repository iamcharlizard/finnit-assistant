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
import { cn } from '@finnit/ui/lib/utils';

import type { ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import type { LentRow } from '@finnit/core/debts/detail-view';

/**
 * Each purchase (or amount) of a loan as a card, like the debts': what it
 * cost and what is repaid, how much of it is paid (a bar by amount, what is
 * left, "Pagado" and dimmed once paid), a warning when its payments don't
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
        const scheduled = Boolean(schedule && schedule.rows.length > 0);
        // A bar for payments in installments, for amounts paid in part (also a
        // single payment) and for paid ones; its value is by amount.
        const showProgress =
          scheduled || row.paidOff || row.remainingLabel !== null;
        const progressLabel =
          (scheduled ? schedule?.progressLabel : null) ??
          row.remainingLabel ??
          td('lent.paid');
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
            className={cn(
              'flex flex-col gap-3 rounded-card border border-outline bg-surface p-4',
              row.paidOff && 'opacity-70',
            )}
          >
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <h3 className="text-base font-bold text-on-background">
                  {row.description}
                </h3>
                <p className="text-xs text-on-surface-variant">{facts}</p>
                {row.paidOff ? (
                  <Badge variant="income" className="mt-1 self-start">
                    {td('lent.paid')}
                  </Badge>
                ) : null}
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
            {showProgress ? (
              <div className="flex flex-col gap-1 border-t border-outline pt-2">
                <Progress
                  value={row.paidPercent}
                  aria-label={progressLabel}
                  indicatorColor="var(--income)"
                />
                {scheduled || row.remainingLabel ? (
                  <p className="flex flex-wrap justify-between gap-x-3 text-xs text-on-surface-variant">
                    {scheduled ? <span>{schedule?.progressLabel}</span> : null}
                    {row.remainingLabel ? (
                      <span>{row.remainingLabel}</span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
