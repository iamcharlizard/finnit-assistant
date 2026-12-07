'use client';

import { useTranslations } from 'next-intl';
import { CalendarClock, HandCoins, ListOrdered } from 'lucide-react';

import { TabsList, TabsTrigger } from '@finnit/ui/components/ui/tabs';

import { TOOLBAR_ATTR } from '@/components/sticky/use-sticky-tops';
import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import {
  CARD_PERIOD_TABS,
  type CardPeriodTab,
} from '@finnit/core/accounts/card-period-tabs';
import { InstallmentsHead } from '../tabs/installments-tab';
import { MovementsHead } from '../tabs/movements-tab';
import { PaymentsHead } from '../tabs/payments-tab';

const TAB = 'flex-1 px-2 sm:flex-none sm:px-4';
const ICONS = {
  movements: ListOrdered,
  payments: HandCoins,
  installments: CalendarClock,
} as const;

/**
 * The part of the cycle that stays put while its list scrolls: the tabs
 * and the open tab's head (figures, notes). It sticks under the
 * page header (`--sticky-top`); the day titles stick under it.
 */
export function PeriodToolbar({
  tab,
  data,
}: {
  tab: CardPeriodTab;
  data: CardPeriodData;
}) {
  const t = useTranslations();
  return (
    <div
      {...{ [TOOLBAR_ATTR]: '' }}
      className="glass sticky top-[var(--sticky-top,6rem)] z-20 flex flex-col gap-3 rounded-3xl border border-glass-border bg-surface/95 p-3 shadow-elevation backdrop-blur-xl"
    >
      <TabsList className="w-full sm:w-fit">
        {CARD_PERIOD_TABS.map((value) => {
          const Icon = ICONS[value];
          return (
            <TabsTrigger key={value} value={value} className={TAB}>
              <Icon aria-hidden />{' '}
              {t(`accounts.cardPeriodMovements.tabs.${value}`)}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {tab === 'movements' ? (
        <MovementsHead data={data} />
      ) : tab === 'payments' ? (
        <PaymentsHead data={data} />
      ) : (
        <InstallmentsHead period={data.period} />
      )}
    </div>
  );
}
