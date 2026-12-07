'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { DayGroups } from '../components/day-groups';

/** "Movimientos": the cycle's charges by date and what was spent and paid in it. */
export function MovementsTab({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts');
  const view = data.movements;
  const figures = [
    {
      label: t('cardMovements.count'),
      value: String(view.count),
      tone: 'text-on-background',
    },
    {
      label: t('cardMovements.spent'),
      value: view.spent,
      tone: 'text-expense',
    },
    {
      label: t('cardMovements.paidIn'),
      value: view.paidIn,
      tone: 'text-income',
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-3 gap-3 rounded-[20px] bg-surface p-4 text-sm">
        {figures.map((f) => (
          <div key={f.label}>
            <dt className="text-xs text-on-surface-variant">{f.label}</dt>
            <dd className={`font-bold tabular-nums ${f.tone}`}>{f.value}</dd>
          </div>
        ))}
      </dl>
      {data.previousDue ? (
        <p className="px-1 text-xs text-on-surface-variant">
          {t('cardPeriodMovements.previousNote', { date: data.previousDue })}
        </p>
      ) : null}
      <DayGroups
        groups={view.groups}
        empty={t('cardMovements.empty')}
        creditCardIds={data.creditCardIds}
      />
      <Link
        href={view.historyHref}
        className="self-start px-1 text-sm font-medium text-income hover:underline"
      >
        {view.truncated
          ? t('cardMovements.seeAll')
          : t('cardMovements.openHistory')}
      </Link>
    </div>
  );
}
