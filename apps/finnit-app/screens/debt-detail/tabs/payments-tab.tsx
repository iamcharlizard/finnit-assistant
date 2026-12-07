import * as React from 'react';
import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';

import type { ScheduleRowHandlers } from '../components/schedule-rows';
import type { DebtDetailView } from '../use-debt-detail';
import { RecordedPayments } from './recorded-payments';
import { ScheduledPayments } from './scheduled-payments';

type Part = 'scheduled' | 'recorded';

/**
 * The payments made and, for a personal loan with a scheduled payment, its
 * schedule: a small selector picks one (four tabs don't fit on a phone, so
 * the web's "Programados" and "Registrados" share this one).
 */
export function PaymentsTab({
  view,
  personal,
  handlers,
  onDeletePayment,
}: {
  view: DebtDetailView;
  personal: boolean;
  handlers: ScheduleRowHandlers;
  onDeletePayment: (paymentId: string) => void;
}) {
  const t = useTranslations('debts.detail');
  const [part, setPart] = React.useState<Part>('scheduled');
  const scheduled = personal && Boolean(view.debt.recurringExpenseId);
  if (!scheduled) return <RecordedPayments view={view} onDeletePayment={onDeletePayment} />;
  return (
    <TwView className="gap-4">
      <Segmented
        options={[
          { value: 'scheduled', label: t('tabsShort.scheduled') },
          {
            value: 'recorded',
            label: `${t('tabsShort.payments')} (${view.payments.length})`,
          },
        ]}
        value={part}
        onValueChange={setPart}
        accessibilityLabel={t('tabsShort.amortization')}
      />
      {part === 'scheduled' ? <ScheduledPayments view={view} handlers={handlers} /> : <RecordedPayments view={view} onDeletePayment={onDeletePayment} />}
    </TwView>
  );
}
