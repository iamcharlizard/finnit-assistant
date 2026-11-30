'use client';

import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type {
  ScheduleRow,
  ScheduleRowPart,
} from '@finnit/core/debts/detail-view';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * What one payment of the loan covers: each purchase's installment with its
 * amount; an open one opens to change its date or amount, like from the
 * purchase's own payments. Mounted while open.
 */
export function PaymentPartsDialog({
  row,
  canEdit,
  onEdit,
  onClose,
}: {
  row: ScheduleRow;
  canEdit: (part: ScheduleRowPart) => boolean;
  onEdit: (part: ScheduleRowPart) => void;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tc = useTranslations('debts.chargeSchedule');
  const td = useTranslations('debts.detail');
  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>
            {tc('concepts.title', { date: row.dateLabel })}
          </DialogTitle>
          <DialogDescription>{tc('concepts.description')}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="divide-y divide-outline rounded-card border border-outline">
            {row.parts.map((part) => (
              <li
                key={`${part.chargeId}-${part.number}`}
                className="flex items-center gap-3 px-3 py-2"
              >
                <span className="min-w-0 flex-1 text-sm tabular-nums">
                  {part.label}
                </span>
                <span className="text-sm font-semibold tabular-nums">
                  {part.amountLabel}
                </span>
                {canEdit(part) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`${tc('edit.action')}: ${part.label}`}
                    title={tc('edit.action')}
                    onClick={() => exit.close(() => onEdit(part))}
                  >
                    <Pencil aria-hidden />
                  </Button>
                ) : (
                  <span className="size-7" aria-hidden />
                )}
              </li>
            ))}
          </ul>
          <p className="flex justify-between px-1 text-sm">
            <span className="font-medium">{td('columns.payment')}</span>
            <span className="font-semibold tabular-nums">
              {row.amountLabel}
            </span>
          </p>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
