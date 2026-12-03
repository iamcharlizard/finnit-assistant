'use client';

import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import { ChargeInstallmentEditDialog } from '@/components/debts/charge-installment-edit-dialog';
import { ChargePaymentsDialog } from '@/components/debts/charge-payments-dialog';
import { PaymentPartsDialog } from '@/components/debts/payment-parts-dialog';
import type {
  ChargeInstallmentRow,
  ChargeScheduleView,
} from '@finnit/core/debts/charge-schedule-view';
import type { ScheduleRowPart } from '@finnit/core/debts/detail-view';
import type { LoanDetailData } from '@/lib/debts/load';
import type { Panel } from '../use-loan-dialogs';

/**
 * The purchase panel open, if any: a purchase's payments, what one
 * payment of the loan covers, or one installment being edited (closing
 * it goes back to where it was opened from).
 */
export function PurchasePanels({
  data,
  panel,
  setPanel,
  chargeViews,
  refresh,
}: {
  data: LoanDetailData;
  panel: Panel | null;
  setPanel: (panel: Panel | null) => void;
  chargeViews: Map<string, ChargeScheduleView>;
  refresh: () => void;
}) {
  const { view, loanSchedule } = data;
  const debt = view.debt;
  const tc = useTranslations('debts.chargeSchedule');

  /** The editable installment behind a payment's part, if it can change. */
  const installmentOf = (
    part: ScheduleRowPart,
  ): ChargeInstallmentRow | null => {
    if (!part.chargeId || !part.installmentId) return null;
    const found = chargeViews
      .get(part.chargeId)
      ?.rows.find((r) => r.id === part.installmentId);
    return found?.editable ? found : null;
  };
  const panelCharge =
    panel && panel.kind !== 'parts'
      ? (debt.charges.find((c) => c.id === panel.chargeId) ?? null)
      : null;
  const panelChargeView = panelCharge
    ? (chargeViews.get(panelCharge.id) ?? null)
    : null;
  const partsRow =
    panel?.kind === 'parts'
      ? (view.schedule.find((r) => r.key === panel.rowKey) ?? null)
      : null;
  const editingInstallment =
    panel?.kind === 'installment' && panelChargeView
      ? (panelChargeView.rows.find((r) => r.id === panel.installmentId) ?? null)
      : null;

  return (
    <>
      {panel?.kind === 'charge' && panelCharge && panelChargeView ? (
        <ChargePaymentsDialog
          key={panelCharge.id}
          view={panelChargeView}
          charge={panelCharge}
          loanName={view.name}
          onEdit={(row) =>
            setPanel({
              kind: 'installment',
              chargeId: panelCharge.id,
              installmentId: row.id,
              back: panel,
            })
          }
          onSettled={(message) => {
            toast.success(message);
            refresh();
          }}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel?.kind === 'parts' && partsRow ? (
        <PaymentPartsDialog
          row={partsRow}
          canEdit={(part) => installmentOf(part) !== null}
          onEdit={(part) => {
            if (part.chargeId && part.installmentId) {
              setPanel({
                kind: 'installment',
                chargeId: part.chargeId,
                installmentId: part.installmentId,
                back: panel,
              });
            }
          }}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel?.kind === 'installment' &&
      panelChargeView &&
      editingInstallment?.id ? (
        <ChargeInstallmentEditDialog
          debt={debt}
          schedule={loanSchedule}
          rows={panelChargeView.rows}
          row={{ ...editingInstallment, id: editingInstallment.id }}
          onClose={() => setPanel(panel.back)}
          onSaved={() => {
            setPanel(panel.back);
            toast.success(tc('edit.saved'));
            refresh();
          }}
        />
      ) : null}
    </>
  );
}
