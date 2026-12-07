import { useRouter } from 'expo-router';

import { reversalPlanPrefill } from '@finnit/core/debts/installments-reversal';
import { dayKeyOf } from '@finnit/core/finance/dates';
import type { TransactionDetailData } from '@finnit/core/transaction-detail/request';

import { LinkCardInstallmentSheet } from '@/components/card-installments/link-card-installment-sheet';
import { LinkInstallmentsReversalSheet } from '@/components/card-installments/link-installments-reversal-sheet';

/**
 * A movement's credit-card sheets: "Ligar a compra a meses" (`card`, an
 * expense) and "Es el paso a meses de…" (`reversal`, the bank's credit).
 * "Crear compra a meses" opens "Nueva deuda" filled in.
 */
export function CardSheets({
  name,
  data,
  onClose,
  done,
}: {
  name: 'card' | 'reversal';
  data: TransactionDetailData;
  onClose: () => void;
  /** Close, toast the message and reload. */
  done: (message: string) => void;
}) {
  const router = useRouter();
  const { view, transaction } = data;

  if (name === 'reversal') {
    return (
      <LinkInstallmentsReversalSheet
        transaction={transaction}
        onClose={onClose}
        onChanged={done}
        onCreate={(candidate) => {
          const prefill = reversalPlanPrefill(candidate, {
            id: transaction.id,
            accountId: transaction.accountId,
          });
          onClose();
          router.push({
            pathname: '/new-debt',
            params: {
              kind: 'card_installments',
              account: prefill.accountId,
              amount: prefill.principal,
              date: prefill.purchaseDate,
              ...(prefill.name ? { name: prefill.name } : {}),
              ...(prefill.purchaseTransactionId
                ? { tx: prefill.purchaseTransactionId }
                : {}),
              reversal: prefill.reversalTransactionId,
            },
          });
        }}
      />
    );
  }

  return (
    <LinkCardInstallmentSheet
      transaction={transaction}
      onClose={onClose}
      onChanged={done}
      onCreate={() => {
        onClose();
        router.push({
          pathname: '/new-debt',
          params: {
            kind: 'card_installments',
            account: transaction.accountId,
            amount: transaction.amount.toFixed(2),
            date: dayKeyOf(transaction.txnDate),
            name: view.title,
            tx: transaction.id,
          },
        });
      }}
    />
  );
}
