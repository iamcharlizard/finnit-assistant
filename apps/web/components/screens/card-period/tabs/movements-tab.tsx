'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { DayGroups } from '../components/day-groups';

/**
 * "Gastos", the fixed part (in the toolbar): how many charges the cycle
 * has and what they add up to. Payments to it have their own tab.
 */
export function MovementsHead({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const view = data.movements;
  const figures = [
    {
      label: t('chargesCount'),
      value: String(view.chargesCount),
      tone: 'text-on-background',
    },
    { label: t('chargesTotal'), value: view.spent, tone: 'text-expense' },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-[20px] bg-muted/50 p-3 text-sm">
      {figures.map((f) => (
        <div key={f.label}>
          <dt className="text-xs text-on-surface-variant">{f.label}</dt>
          <dd className={`font-bold tabular-nums ${f.tone}`}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Gastos", the list that scrolls: the cycle's charges by day. */
export function MovementsTab({ data }: { data: CardPeriodData }) {
  const t = useTranslations('accounts');
  const view = data.movements;
  return (
    <div className="flex flex-col gap-4">
      <DayGroups
        groups={view.charges}
        empty={t('cardPeriodMovements.chargesEmpty')}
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
