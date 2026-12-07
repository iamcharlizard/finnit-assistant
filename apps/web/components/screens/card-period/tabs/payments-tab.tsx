'use client';

import { useTranslations } from 'next-intl';

import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { DayGroups } from '../components/day-groups';

const NOTE = 'px-1 text-xs text-on-surface-variant';

/**
 * "Pagos al periodo", the fixed part (in the toolbar): what paid the cycle
 * between its cut-off and its due date (what "Pagado" adds up; a running
 * cycle has none yet), and notes on what else the list shows.
 */
export function PaymentsHead({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  return (
    <>
      {data.period.status === 'open' ? (
        <p className="px-1 text-sm text-on-surface-variant">
          {t('paymentsOpen', { date: data.statementDate })}
        </p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h2 className="text-base font-bold text-on-background">
              {t('payments')}
            </h2>
            <span className="text-sm font-bold tabular-nums text-income">
              {data.movements.paymentsTotal}
            </span>
          </div>
          <p className={NOTE}>
            {t('paymentsHint', { date: data.paymentDueDate })}
          </p>
        </>
      )}
      {data.movements.otherCreditsCount > 0 ? (
        <p className={NOTE}>{t('otherCreditsNote')}</p>
      ) : null}
      {data.previousDue ? (
        <p className={NOTE}>{t('previousNote', { date: data.previousDue })}</p>
      ) : null}
    </>
  );
}

/**
 * "Pagos al periodo", the list that scrolls: those payments and the
 * cycle's other credits (refunds, adjustments), by day.
 */
export function PaymentsTab({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const groups = data.movements.payments;
  if (data.period.status === 'open' && groups.length === 0) return null;
  return (
    <DayGroups
      groups={groups}
      empty={t('paymentsEmpty')}
      creditCardIds={data.creditCardIds}
    />
  );
}
