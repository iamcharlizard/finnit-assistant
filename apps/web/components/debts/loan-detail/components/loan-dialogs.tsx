'use client';

import { useTranslations } from 'next-intl';

import { toast } from '@finnit/ui/components/ui/toaster';

import { InstallmentEditDialog } from '@/components/debts/installment-edit-dialog';
import { useLenderDialogs } from '@/components/debts/lender-dialogs/lender-dialogs-provider';
import { LenderPaymentDialog } from '@/components/debts/lender-payment-dialog/lender-payment-dialog';
import { LenderReopenDialog } from '@/components/debts/lender-reopen-dialog/lender-reopen-dialog';
import { PaymentDialog } from '@/components/debts/payment-dialog/payment-dialog';
import { RescheduleDialog } from '@/components/debts/reschedule-dialog';
import { LinkExpenseDialog } from '@/components/loan-links/link-expense-dialog';
import { UnlinkLoanDialog } from '@/components/loan-links/unlink-loan-dialog';
import { pendingPayments } from '@finnit/core/debts/allocation';
import { cardTermsOf } from '@finnit/core/debts/card-installments';
import { lenderTargetOf } from '@finnit/core/debts/lender-payment';
import type { ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import { isLoanContainer } from '@finnit/core/debts/types';
import type { LoanDetailData } from '@/lib/debts/load';
import { useLocalizer } from '@/lib/i18n/client';
import type { LoanDialogs as Dialogs } from '../use-loan-dialogs';
import { ChargeDialog } from './charge-dialog/charge-dialog';
import { PurchasePanels } from './purchase-panels';

/**
 * The loan's dialogs, each mounted while open: paying, adding or editing
 * an amount, linking or unlinking an expense, moving a payment, editing a
 * card installment, reopening a personal loan's payment, and the purchase
 * panels. Each one saved refreshes the
 * loan with a toast.
 */
export function LoanDialogs({
  data,
  dialogs,
  chargeViews,
  refresh,
}: {
  data: LoanDetailData;
  dialogs: Dialogs;
  chargeViews: Map<string, ChargeScheduleView>;
  refresh: () => void;
}) {
  const { view, accounts, categories, today } = data;
  const debt = view.debt;
  const { t } = useLocalizer();
  const lender = useLenderDialogs();
  const td = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
  const { paying, adding, linkingRow, unlinkingRow, moving, editingRow } =
    dialogs;
  const editingCharge =
    typeof adding === 'string'
      ? debt.charges.find((charge) => charge.id === adding)
      : undefined;

  const onPaid = () => {
    dialogs.setPaying(null);
    toast.success(t('debts.toasts.paid', { name: view.name }));
    refresh();
  };

  return (
    <>
      {paying && debt.loanType === 'personal' ? (
        // A personal loan is paid with everything owed to its lender.
        <LenderPaymentDialog
          target={lenderTargetOf(debt)}
          lenderName={debt.lenderName ?? debt.name}
          preselect={
            paying.row
              ? {
                  debtId: debt.id,
                  dueDate: paying.row.dueDate,
                  occurrenceId: paying.row.occurrenceId,
                }
              : undefined
          }
          accounts={accounts}
          categories={categories}
          today={today}
          onClose={() => dialogs.setPaying(null)}
          onSaved={onPaid}
        />
      ) : paying ? (
        <PaymentDialog
          debt={debt}
          remainingLabel={view.remaining}
          installment={
            paying.row?.occurrenceId
              ? {
                  occurrenceId: paying.row.occurrenceId,
                  amount: paying.row.amount,
                  dateLabel: paying.row.dateLabel,
                  amountLabel: paying.row.amountLabel,
                }
              : undefined
          }
          pending={
            isLoanContainer(debt) ? pendingPayments(view.schedule) : undefined
          }
          accounts={accounts}
          categories={categories}
          today={today}
          onClose={() => dialogs.setPaying(null)}
          onSaved={onPaid}
        />
      ) : null}
      {adding ? (
        <ChargeDialog
          debt={debt}
          charge={editingCharge}
          accounts={accounts}
          categories={categories}
          today={today}
          editedPayments={
            editingCharge
              ? Boolean(chargeViews.get(editingCharge.id)?.hasEdits)
              : false
          }
          onClose={() => dialogs.setAdding(false)}
          onSaved={() => {
            // A new purchase: its payments open once it shows up, to adjust them.
            if (!editingCharge) dialogs.awaitNewCharge();
            dialogs.setAdding(false);
            toast.success(td(editingCharge ? 'chargeUpdated' : 'chargeAdded'));
            refresh();
          }}
        />
      ) : null}
      {linkingRow?.linkOccurrenceId ? (
        <LinkExpenseDialog
          occurrenceId={linkingRow.linkOccurrenceId}
          dateLabel={linkingRow.dateLabel}
          amountLabel={linkingRow.amountLabel}
          today={today}
          onClose={() => dialogs.setLinkingRow(null)}
          onLinked={() => {
            dialogs.setLinkingRow(null);
            toast.success(tl('expense.done'));
            refresh();
          }}
          onNeedsLender={(transactionId) => {
            // A personal loan's payment with another amount: "Pagar a …".
            dialogs.setLinkingRow(null);
            lender.payWithMovement({
              debtId: debt.id,
              dueDate: linkingRow.dueDate,
              occurrenceId: linkingRow.linkOccurrenceId!,
              transactionId,
              onSaved: () => {
                toast.success(tl('expense.done'));
                refresh();
              },
            });
          }}
        />
      ) : null}
      {dialogs.reopening ? (
        <LenderReopenDialog
          itemId={dialogs.reopening}
          onClose={() => dialogs.reopen(null)}
          onSaved={() => {
            dialogs.reopen(null);
            toast.success(t('recurring.toasts.reopen', { name: view.name }));
            refresh();
          }}
        />
      ) : null}
      {unlinkingRow?.unlinkOccurrenceId ? (
        <UnlinkLoanDialog
          occurrenceId={unlinkingRow.unlinkOccurrenceId}
          onClose={() => dialogs.setUnlinkingRow(null)}
          onUnlinked={() => {
            dialogs.setUnlinkingRow(null);
            toast.success(tl('unlink.done'));
            refresh();
          }}
        />
      ) : null}
      {moving?.occurrenceId ? (
        <RescheduleDialog
          row={{ ...moving, occurrenceId: moving.occurrenceId }}
          onClose={() => dialogs.setMoving(null)}
          onSaved={() => {
            dialogs.setMoving(null);
            toast.success(td('rescheduled'));
            refresh();
          }}
        />
      ) : null}
      {editingRow?.editOccurrenceId ? (
        <InstallmentEditDialog
          row={{ ...editingRow, editOccurrenceId: editingRow.editOccurrenceId }}
          total={debt.installmentsTotal ?? view.schedule.length}
          terms={cardTermsOf(
            accounts.find((a) => a.id === debt.linkedAccountId),
          )}
          onClose={() => dialogs.setEditingRow(null)}
          onSaved={() => {
            dialogs.setEditingRow(null);
            toast.success(td('editInstallment.saved'));
            refresh();
          }}
        />
      ) : null}
      <PurchasePanels
        data={data}
        panel={dialogs.panel}
        setPanel={dialogs.setPanel}
        chargeViews={chargeViews}
        refresh={refresh}
      />
    </>
  );
}
