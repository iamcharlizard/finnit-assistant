import * as React from 'react';
import { useTranslations } from 'use-intl';

import { debtErrorMessage } from '@finnit/core/debts/api';
import { lenderPaymentErrorKey } from '@finnit/core/debts/lender-payment';
import { linkLoanPayment, type PaymentSource } from '@finnit/core/debts/links';
import { payWithExpense, recurringErrorMessage } from '@finnit/core/recurring/api';
import type { DayKey } from '@finnit/core/finance/dates';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { ExpensePicker } from './expense-picker';

/**
 * "Ligar gasto" on a payment (open, or paid without a movement) of a loan or
 * a recurring expense: pick the expense that paid it. A personal loan's
 * payment that owes another amount answers needsReceiver: `onNeedsLender`
 * then opens "Pagar a …" with that expense as the payment.
 */
export function LinkExpenseSheet({
  source = 'loan',
  occurrenceId,
  dateLabel,
  amountLabel,
  today,
  onClose,
  onLinked,
  onNeedsLender,
}: {
  source?: PaymentSource;
  occurrenceId: string;
  dateLabel: string;
  amountLabel: string;
  today: DayKey;
  onClose: () => void;
  onLinked: () => void;
  onNeedsLender?: (transactionId: string) => void;
}) {
  const l = useLocalizer();
  const gql = useGql();
  const t = useTranslations('debts.links');
  const tc = useTranslations('common');
  const [transactionId, setTransactionId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function save() {
    if (!transactionId) return;
    setSaving(true);
    setError(null);
    try {
      if (source === 'loan') await linkLoanPayment(occurrenceId, transactionId, gql);
      else await payWithExpense(occurrenceId, transactionId, gql);
      onLinked();
    } catch (e) {
      if (source === 'loan' && onNeedsLender && lenderPaymentErrorKey(e) === 'debts.lenderPayment.errors.needsReceiver') {
        onNeedsLender(transactionId);
        return;
      }
      setError(source === 'loan' ? debtErrorMessage(e, l.t) : recurringErrorMessage(e, l.t));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={t('expense.title')}
      description={t('expense.description', { date: dateLabel, amount: amountLabel })}
      closeLabel={tc('close')}
      footer={<Button label={saving ? t('saving') : t('expense.submit')} onPress={save} disabled={saving || !transactionId} className="w-full" />}>
      <SheetBody maxHeight={520}>
        <ExpensePicker source={source} occurrenceId={occurrenceId} today={today} value={transactionId} onChange={setTransactionId} />
        {error ? <Text className="text-[13px] text-expense">{error}</Text> : null}
      </SheetBody>
    </Sheet>
  );
}
