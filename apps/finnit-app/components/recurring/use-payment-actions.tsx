import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { lenderTargetOf, type LenderTarget } from '@finnit/core/debts/lender-payment';
import type { LoanType } from '@finnit/core/debts/types';
import { answerRecurringMatch, recurringErrorMessage, runPaymentAction } from '@finnit/core/recurring/api';
import type { PaymentAction } from '@finnit/core/recurring/types';
import type { PaymentItem } from '@finnit/core/recurring/view';
import type { DayKey } from '@finnit/core/finance/dates';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { LenderPaymentSheet } from '@/components/debts/lender-payment/lender-payment-sheet';
import { LinkExpenseSheet } from '@/components/loan-links/link-expense-sheet';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';
import { PayChoiceSheet } from './pay-choice-sheet';

/** Whether a loan is paid to its lender (personal loans) and who that is. */
const DEBT_LENDER_QUERY = `query DebtLender($id: String!) { debt(id: $id) { id loanType lenderContactId } }`;

interface DebtLender {
  id: string;
  loanType: LoanType | null;
  lenderContactId: string | null;
}

/**
 * What a payment's buttons do, wherever payments are listed: "Marcar
 * pagado" asks how it was paid (record the expense, link one, or only mark
 * it); "Ligar gasto" (paid by hand) picks the expense; skip and reopen run
 * right away. An open payment of a personal loan opens "Pagar a Oscar"
 * instead, with its items ticked (`openLoan`, also when tapped). Render
 * `sheets` once on the screen.
 */
export function usePaymentActions({ today }: { today: DayKey }) {
  const t = useTranslations('recurring');
  const l = useLocalizer();
  const gql = useGql();
  const router = useRouter();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [choosing, setChoosing] = React.useState<PaymentItem | null>(null);
  const [linking, setLinking] = React.useState<PaymentItem | null>(null);
  const [lender, setLender] = React.useState<{ item: PaymentItem; target: LenderTarget } | null>(null);

  const changed = () => {
    requestWidgetSync();
    // A payment paid with an expense moves balances: Inicio and the history reload too.
    emitTransactionsChanged();
  };

  async function mutate(item: PaymentItem, action: 'pay' | 'skip' | 'reopen') {
    if (!item.occurrenceId) return;
    setBusyKey(item.key);
    try {
      await runPaymentAction(action, item.occurrenceId, gql);
      toast.success(t(`toasts.${action}`, { name: item.name }));
      setChoosing(null);
      changed();
    } catch (e) {
      toast.error(recurringErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  function register(item: PaymentItem) {
    setChoosing(null);
    if (!item.occurrenceId) return;
    router.push({
      pathname: '/new-entry',
      params: { action: 'expense', pays: item.occurrenceId, paysDue: item.day },
    });
  }

  /** "Coincidencia por confirmar": yes, that bank charge is it (or no). */
  async function answer(item: PaymentItem, accept: boolean) {
    if (!item.match) return;
    setBusyKey(item.key);
    try {
      await answerRecurringMatch(item.match, accept, gql);
      toast.success(t(accept ? 'toasts.confirm' : 'toasts.dismiss', { name: item.name }));
      changed();
    } catch (e) {
      toast.error(recurringErrorMessage(e, l.t));
    } finally {
      setBusyKey(null);
    }
  }

  /**
   * An open payment of a personal loan opens the lender's payment sheet;
   * anything else (or when the loan can't be read) runs `otherwise`.
   */
  async function openLoan(item: PaymentItem, otherwise: () => void) {
    const debtId = item.debtId;
    if (!debtId || !item.open) return otherwise();
    setBusyKey(item.key);
    let target: LenderTarget | null = null;
    try {
      const { debt } = await gql<{ debt: DebtLender }>(DEBT_LENDER_QUERY, { id: debtId });
      if (debt.loanType === 'personal') target = lenderTargetOf(debt);
    } catch {
      target = null;
    } finally {
      setBusyKey(null);
    }
    if (target) setLender({ item, target });
    else otherwise();
  }

  function run(item: PaymentItem, action: PaymentAction) {
    if (action === 'pay') void openLoan(item, () => setChoosing(item));
    else if (action === 'link') setLinking(item);
    else if (action === 'confirm' || action === 'dismiss') void answer(item, action === 'confirm');
    else void mutate(item, action);
  }

  const sheets = (
    <>
      {choosing ? (
        <PayChoiceSheet
          item={choosing}
          busy={busyKey === choosing.key}
          onRegister={() => register(choosing)}
          onLink={() => {
            setLinking(choosing);
            setChoosing(null);
          }}
          onMarkOnly={() => void mutate(choosing, 'pay')}
          onClose={() => setChoosing(null)}
        />
      ) : null}
      {linking?.occurrenceId ? (
        <LinkExpenseSheet
          source={linking.debtId ? 'loan' : 'recurring'}
          occurrenceId={linking.occurrenceId}
          dateLabel={linking.dateLabel}
          amountLabel={linking.amountLabel}
          today={today}
          onClose={() => setLinking(null)}
          onLinked={() => {
            toast.success(t('toasts.linked', { name: linking.name }));
            setLinking(null);
            changed();
          }}
        />
      ) : null}
      {lender ? (
        <LenderPaymentSheet
          target={lender.target}
          from={{
            debtId: lender.item.debtId!,
            dueDate: lender.item.day,
            occurrenceId: lender.item.occurrenceId,
            accountId: lender.item.accountId,
          }}
          today={today}
          onClose={() => setLender(null)}
          onSaved={() => {
            // The sheet already reloaded lists and the widget.
            toast.success(l.t('debts.toasts.paid', { name: lender.item.name }));
            setLender(null);
          }}
        />
      ) : null}
    </>
  );

  return { run, openLoan, busyKey, sheets };
}
