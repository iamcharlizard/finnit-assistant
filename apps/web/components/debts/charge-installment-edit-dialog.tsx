'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Checkbox } from '@finnit/ui/components/ui/checkbox';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { Label } from '@finnit/ui/components/ui/label';
import { MoneyInput } from '@finnit/ui/components/ui/money-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import {
  debtErrorMessage,
  updateChargeInstallment,
} from '@finnit/core/debts/api';
import {
  installmentDateOptions,
  type ChargeInstallmentRow,
} from '@finnit/core/debts/charge-schedule-view';
import type {
  ApiDebtDetail,
  ApiLoanScheduleItem,
} from '@finnit/core/debts/types';
import { fullDate, type DayKey } from '@finnit/core/finance/dates';
import { parseAmount } from '@finnit/core/new-entry/form';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * One payment of a financed purchase: another of the loan's due dates
 * (after the previous payment; with "mover también los siguientes" the
 * next ones move by as many dates) and its amount. Mounted while open.
 */
export function ChargeInstallmentEditDialog({
  debt,
  schedule,
  rows,
  row,
  onClose,
  onSaved,
}: {
  debt: ApiDebtDetail;
  schedule: ApiLoanScheduleItem[];
  /** Every payment of the purchase (to know its neighbours). */
  rows: ChargeInstallmentRow[];
  row: ChargeInstallmentRow & { id: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const te = useTranslations('debts.chargeSchedule.edit');
  const locale = useLocale();
  const selectId = React.useId();
  const [day, setDay] = React.useState<DayKey>(row.dueDate);
  const [amount, setAmount] = React.useState(row.amount.toFixed(2));
  const [shift, setShift] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const isLast = row.number >= Math.max(...rows.map((r) => r.number));
  const options = React.useMemo(
    () =>
      installmentDateOptions(
        debt,
        schedule,
        rows,
        row.number,
        shift && !isLast,
      ),
    [debt, schedule, rows, row.number, shift, isLast],
  );
  // A date that no longer fits once "move the next ones" is off goes back to its own.
  const chosen = options.includes(day) ? day : row.dueDate;
  const value = parseAmount(amount);
  const amountError =
    value === null || value <= 0 ? te('amountRequired') : null;
  const guard = useConflictGuard('DebtChargeInstallment', row.id, row.version, {
    dueDate: `${row.dueDate}T00:00:00.000Z`,
    amount: row.amount,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (amountError || value === null) return;
    setSaving(true);
    setError(null);
    try {
      await guard((run) =>
        updateChargeInstallment(
          {
            id: row.id,
            ...(chosen !== row.dueDate && { dueDate: chosen }),
            ...(value !== row.amount && { amount: value }),
            shiftFollowing: shift && !isLast,
          },
          run,
        ),
      );
      exit.after(onSaved)();
    } catch (cause) {
      if (isConflictReloaded(cause)) return exit.close(onClose);
      setError(debtErrorMessage(cause, t));
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-md"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {te('title', { number: row.number, total: row.of })}
            </DialogTitle>
            <DialogDescription>{te('description')}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={selectId} className="px-1">
                {te('date')}
              </Label>
              <Select value={chosen} onValueChange={(next) => setDay(next)}>
                <SelectTrigger id={selectId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {options.map((option) => (
                    <SelectItem key={option} value={option}>
                      {fullDate(option, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <MoneyInput
              label={te('amount')}
              value={amount}
              onValueChange={setAmount}
              error={amountError ?? undefined}
            />
            {isLast ? null : (
              <div className="flex items-center gap-3 px-1">
                <Checkbox
                  id="charge-installment-shift"
                  checked={shift}
                  onCheckedChange={(checked) => setShift(checked === true)}
                />
                <label
                  htmlFor="charge-installment-shift"
                  className="text-sm text-on-surface-variant"
                >
                  {te('shift')}
                </label>
              </div>
            )}
            {error ? (
              <p role="alert" className="text-[13px] text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" variant="secondary" disabled={saving}>
              {saving ? te('saving') : te('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
