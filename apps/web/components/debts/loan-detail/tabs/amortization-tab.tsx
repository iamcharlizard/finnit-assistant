'use client';

import { useTranslations } from 'next-intl';

import { ScheduleFilterBar } from '@/components/debts/schedule-filter-bar';
import {
  filterSchedule,
  schedulePurchaseOptions,
  type ScheduleFilters,
} from '@finnit/core/debts/charge-schedule-view';
import type { LoanDetailView } from '@finnit/core/debts/detail-view';
import { useLocalizer } from '@/lib/i18n/client';
import { LoanAmortizationTable } from '../components/loan-amortization-table';
import type { LoanDialogs } from '../use-loan-dialogs';

/**
 * "Tabla de amortización": every payment of the loan, narrowed by the
 * filter bar; each row's menu opens the loan's dialogs.
 */
export function AmortizationTab({
  view,
  filters,
  onFilters,
  dialogs,
  onOpenMovement,
  cardPurchase,
}: {
  view: LoanDetailView;
  filters: ScheduleFilters;
  onFilters: (filters: ScheduleFilters) => void;
  dialogs: LoanDialogs;
  onOpenMovement: (transactionId: string) => void;
  /** Card purchases edit their installments instead of paying them. */
  cardPurchase: boolean;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.scheduleFilters');
  const filtered = filterSchedule(view.schedule, filters);

  return (
    <>
      <ScheduleFilterBar
        filters={filters}
        purchases={schedulePurchaseOptions(view.debt, t)}
        shown={filtered.length}
        total={view.schedule.length}
        onChange={onFilters}
      />
      {filtered.length === 0 && view.schedule.length > 0 ? (
        <p className="px-1 text-sm text-on-surface-variant">{tf('empty')}</p>
      ) : (
        <LoanAmortizationTable
          rows={filtered}
          hasBreakdown={view.hasBreakdown}
          hasFees={view.hasFees}
          onPay={(row) => dialogs.setPaying({ row })}
          onReschedule={dialogs.setMoving}
          onLinkExpense={dialogs.setLinkingRow}
          onUnlink={dialogs.setUnlinkingRow}
          onOpenMovement={onOpenMovement}
          onEditInstallment={cardPurchase ? dialogs.setEditingRow : undefined}
          onParts={(row) =>
            dialogs.setPanel({ kind: 'parts', rowKey: row.key })
          }
        />
      )}
    </>
  );
}
