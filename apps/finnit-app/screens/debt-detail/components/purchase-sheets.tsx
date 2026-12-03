import { useTranslations } from 'use-intl';

import type { ChargeInstallmentRow } from '@finnit/core/debts/charge-schedule-view';
import type { ScheduleRowPart } from '@finnit/core/debts/detail-view';

import { ChargeInstallmentEditSheet } from '@/components/debts/charge-installment-edit-sheet';
import { ChargePaymentsSheet } from '@/components/debts/charge-payments-sheet';
import { PaymentPartsSheet } from '@/components/debts/payment-parts-sheet';

import type { ChargeScheduleView, DebtDetailView } from '../use-debt-detail';

/**
 * The purchase sheets open one at a time: a purchase's payments, what one
 * payment of the loan covers, or one installment being edited (closing it
 * goes back to where it was opened from).
 */
export type Panel =
  | { kind: 'charge'; chargeId: string }
  | { kind: 'parts'; rowKey: string }
  | { kind: 'installment'; chargeId: string; installmentId: string; back: Panel | null };

/** The open purchase sheet, built from the latest data. */
export function PurchaseSheets({
  panel,
  onPanel,
  view,
  chargeViews,
  onChanged,
}: {
  panel: Panel | null;
  onPanel: (panel: Panel | null) => void;
  view: DebtDetailView;
  chargeViews: Map<string, ChargeScheduleView>;
  onChanged: (message: string) => void;
}) {
  const tc = useTranslations('debts.chargeSchedule');
  const { debt } = view;
  if (!panel) return null;

  if (panel.kind === 'parts') {
    const partsRow = view.schedule.find((r) => r.key === panel.rowKey);
    if (!partsRow) return null;
    /** The editable installment behind a payment's part, if it can change. */
    const installmentOf = (part: ScheduleRowPart): ChargeInstallmentRow | null => {
      if (!part.chargeId || !part.installmentId) return null;
      const found = chargeViews.get(part.chargeId)?.rows.find((r: ChargeInstallmentRow) => r.id === part.installmentId);
      return found?.editable ? found : null;
    };
    return (
      <PaymentPartsSheet
        row={partsRow}
        canEdit={(part) => installmentOf(part) !== null}
        onEdit={(part) => {
          if (part.chargeId && part.installmentId) {
            onPanel({ kind: 'installment', chargeId: part.chargeId, installmentId: part.installmentId, back: panel });
          }
        }}
        onClose={() => onPanel(null)}
      />
    );
  }

  const charge = debt.charges.find((c) => c.id === panel.chargeId);
  const chargeView = charge ? chargeViews.get(charge.id) : undefined;
  if (!chargeView) return null;

  if (panel.kind === 'charge') {
    return (
      <ChargePaymentsSheet
        view={chargeView}
        loanName={view.name}
        onEdit={(row) => onPanel({ kind: 'installment', chargeId: chargeView.chargeId, installmentId: row.id, back: panel })}
        onSettled={(message) => onChanged(message)}
        onClose={() => onPanel(null)}
      />
    );
  }

  const editingRow = chargeView.rows.find((r: ChargeInstallmentRow) => r.id === panel.installmentId);
  if (!editingRow?.id) return null;
  return (
    <ChargeInstallmentEditSheet
      debt={debt}
      schedule={view.loanSchedule}
      rows={chargeView.rows}
      row={{ ...editingRow, id: editingRow.id }}
      onClose={() => onPanel(panel.back)}
      onSaved={() => {
        onPanel(panel.back);
        onChanged(tc('edit.saved'));
      }}
    />
  );
}
