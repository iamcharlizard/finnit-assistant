'use client';

import { useTranslations } from 'next-intl';

import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { DayGroups } from '../components/day-groups';

/**
 * "Pagos al periodo": what paid the cycle between its cut-off and its due
 * date (what "Pagado" adds up). A running cycle has none yet.
 */
export function PaymentsTab({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  if (data.period.status === 'open') {
    return (
      <p className="px-1 text-sm text-on-surface-variant">
        {t('paymentsOpen', { date: data.statementDate })}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="text-base font-bold text-on-background">
          {t('payments')}
        </h2>
        <span className="text-sm font-bold tabular-nums text-income">
          {data.movements.paymentsTotal}
        </span>
      </div>
      <p className="px-1 text-xs text-on-surface-variant">
        {t('paymentsHint', { date: data.paymentDueDate })}
      </p>
      <DayGroups
        groups={data.movements.payments}
        empty={t('paymentsEmpty')}
        creditCardIds={data.creditCardIds}
      />
    </div>
  );
}
