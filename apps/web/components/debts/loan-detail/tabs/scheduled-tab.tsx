'use client';

import { useTranslations } from 'next-intl';

import { InfoHint } from '@finnit/ui/components/ui/info-hint';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';
import { LoanAmortizationTable } from '../components/loan-amortization-table';
import type { LoanDialogs } from '../use-loan-dialogs';

/**
 * "Programados": a personal loan's scheduled payments (its amounts with a
 * deadline or in installments), each one payable, movable or linkable.
 */
export function ScheduledTab({
  rows,
  dialogs,
  onOpenMovement,
}: {
  rows: ScheduleRow[];
  dialogs: LoanDialogs;
  onOpenMovement: (transactionId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  return (
    <section aria-labelledby="loan-scheduled" className="flex flex-col gap-3">
      <h2
        id="loan-scheduled"
        className="flex items-center gap-1 px-1 text-lg font-bold text-on-background"
      >
        {td('scheduledTitle')}
        <InfoHint label={td('scheduledTitle')}>{td('scheduledHint')}</InfoHint>
      </h2>
      <LoanAmortizationTable
        rows={rows}
        hasBreakdown={false}
        hasFees={false}
        onPay={(row) => dialogs.setPaying({ row })}
        onReschedule={dialogs.setMoving}
        onLinkExpense={dialogs.setLinkingRow}
        onUnlink={dialogs.setUnlinkingRow}
        onOpenMovement={onOpenMovement}
        onParts={(row) => dialogs.setPanel({ kind: 'parts', rowKey: row.key })}
        onReopen={dialogs.reopen}
      />
    </section>
  );
}
