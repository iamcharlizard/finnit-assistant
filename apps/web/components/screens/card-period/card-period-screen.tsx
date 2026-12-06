'use client';

import { useTranslations } from 'next-intl';
import { CalendarClock, HandCoins, ListOrdered } from 'lucide-react';

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';

import { CardPeriodSummary } from '@/components/accounts/card-period-summary';
import { PageHeader } from '@/components/page-header';
import { useUrlTab } from '@/components/use-url-tab';
import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { CARD_PERIOD_TABS } from '@finnit/core/accounts/card-period-tabs';
import { InstallmentsTab } from './tabs/installments-tab';
import { MovementsTab } from './tabs/movements-tab';
import { PaymentsTab } from './tabs/payments-tab';

const TAB = 'flex-1 px-2 sm:flex-none sm:px-4';
const ICONS = {
  movements: ListOrdered,
  payments: HandCoins,
  installments: CalendarClock,
} as const;

/**
 * One credit card cycle (/accounts/<id>/periods/<cut-off>), opened from
 * "Ir a detalles del periodo": its summary with "Pagar este periodo", and
 * in tabs (?tab=) its movements as its numbers count them, the payments
 * made to it after the cut-off and the installments it bills.
 */
export function CardPeriodScreen({ data }: { data: CardPeriodData }) {
  const t = useTranslations();
  const [tab, changeTab] = useUrlTab(CARD_PERIOD_TABS);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('accounts.cardPeriodMovements.title', {
          range: data.period.range,
        })}
        subtitle={data.accountLabel}
        back={{ href: data.backHref, label: data.accountLabel }}
      />
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)] @4xl:items-start">
        <CardPeriodSummary
          period={data.period}
          compact
          payLabel={t('cards.period.payThis')}
        />
        <Tabs value={tab} onValueChange={changeTab} className="min-w-0 gap-4">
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
          <TabsContent value="movements">
            <MovementsTab data={data} />
          </TabsContent>
          <TabsContent value="payments">
            <PaymentsTab data={data} />
          </TabsContent>
          <TabsContent value="installments">
            <InstallmentsTab period={data.period} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
