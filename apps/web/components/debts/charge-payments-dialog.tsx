'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { cn } from '@finnit/ui/lib/utils';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import {
  debtErrorMessage,
  settleChargeInstallments,
  type ChargeSettleMode,
} from '@finnit/core/debts/api';
import type {
  ChargeInstallmentRow,
  ChargeInstallmentStatus,
  ChargeScheduleView,
} from '@finnit/core/debts/charge-schedule-view';
import type { ApiDebtCharge } from '@finnit/core/debts/types';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { useLocalizer } from '@/lib/i18n/client';

export const INSTALLMENT_STATUS_BADGE: Record<
  ChargeInstallmentStatus,
  'income' | 'muted' | 'outline' | 'expense'
> = {
  paid: 'income',
  historical: 'muted',
  upcoming: 'outline',
  overdue: 'expense',
};

/**
 * A purchase's payments: each on its due date with its status; an open one
 * opens to change its date or amount. When they don't add up to the
 * purchase's total, an alert offers to make the total their sum or spread
 * the difference over the open ones. Mounted while open.
 */
export function ChargePaymentsDialog({
  view,
  charge,
  loanName,
  onEdit,
  onSettled,
  onClose,
}: {
  view: ChargeScheduleView;
  charge: ApiDebtCharge;
  loanName: string;
  onEdit: (row: ChargeInstallmentRow & { id: string }) => void;
  onSettled: (message: string) => void;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tc = useTranslations('debts.chargeSchedule');
  const [busy, setBusy] = React.useState<ChargeSettleMode | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const notStored = view.rows.some((row) => row.id === null);
  const guard = useConflictGuard(
    'DebtCharge',
    charge.id,
    charge.version,
    charge as unknown as Record<string, unknown>,
  );

  async function settle(mode: ChargeSettleMode) {
    setBusy(mode);
    setError(null);
    try {
      await guard((run) => settleChargeInstallments(view.chargeId, mode, run));
      onSettled(tc(mode === 'total' ? 'settledTotal' : 'settledSpread'));
    } catch (cause) {
      if (!isConflictReloaded(cause)) setError(debtErrorMessage(cause, t));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && busy === null && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{tc('title', { name: view.title })}</DialogTitle>
          <DialogDescription>
            {tc('description', { loan: loanName })}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {view.mismatch ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-input border border-expense/30 bg-expense/10 p-3"
            >
              <p className="text-sm text-on-background">
                {tc(
                  view.mismatch.difference > 0
                    ? 'mismatchMore'
                    : 'mismatchLess',
                  { amount: view.mismatch.differenceLabel },
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => void settle('total')}
                >
                  {tc('updateTotal')}
                </Button>
                {view.canSpread ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => void settle('spread')}
                  >
                    {tc('spread')}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-[13px] text-expense">
              {error}
            </p>
          ) : null}
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-on-surface-variant">{tc('total')}</dt>
              <dd className="font-semibold tabular-nums">{view.totalLabel}</dd>
            </div>
            <div>
              <dt className="text-xs text-on-surface-variant">{tc('sum')}</dt>
              <dd
                className={cn(
                  'font-semibold tabular-nums',
                  view.mismatch && 'text-expense',
                )}
              >
                {view.sumLabel}
              </dd>
            </div>
            <div className="text-right text-xs text-on-surface-variant">
              {view.progressLabel}
            </div>
          </dl>
          {view.rows.length === 0 ? (
            <p className="text-sm text-on-surface-variant">{tc('empty')}</p>
          ) : null}
          {notStored ? (
            <p className="text-xs text-on-surface-variant">{tc('notStored')}</p>
          ) : null}
          <ul className="divide-y divide-outline rounded-card border border-outline">
            {view.rows.map((row) => (
              <li
                key={row.number}
                className="flex items-center gap-3 px-3 py-2"
              >
                <span className="w-10 text-xs text-on-surface-variant tabular-nums">
                  {row.number}/{row.of}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm">{row.dateLabel}</span>
                  <span className="flex flex-wrap gap-1">
                    <Badge variant={INSTALLMENT_STATUS_BADGE[row.status]}>
                      {tc(`status.${row.status}`)}
                    </Badge>
                    {row.edited ? (
                      <Badge variant="muted">{tc('edited')}</Badge>
                    ) : null}
                  </span>
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {row.amountLabel}
                </span>
                {row.editable && row.id ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${tc('edit.action')} ${row.number}`}
                    title={tc('edit.action')}
                    onClick={() =>
                      exit.close(() => onEdit({ ...row, id: row.id! }))
                    }
                  >
                    <Pencil aria-hidden />
                  </Button>
                ) : (
                  <span className="size-7" aria-hidden />
                )}
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
