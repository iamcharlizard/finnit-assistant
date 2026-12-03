'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { CalendarClock, LayoutList, ListOrdered } from 'lucide-react';

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';

import { CardMovementsTab } from '@/components/accounts/card-movements-tab';
import { CardPeriodSpending } from '@/components/accounts/card-period-spending';
import { CardPlansTab } from '@/components/accounts/card-plans-tab';
import { useUrlTab } from '@/components/use-url-tab';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { CARD_TABS } from '@finnit/core/recurring/tabs';

const TAB = 'flex-1 px-2 sm:flex-none sm:px-4';

/**
 * A credit card's own page: Resumen (its figures, `summary`, and spending by
 * period), Movimientos and Planes (?tab=).
 */
export function CardDetailTabs({
  account,
  creditCardIds,
  summary,
}: {
  account: AccountSummary;
  creditCardIds: string[];
  summary: React.ReactNode;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [cardTab, changeCardTab] = useUrlTab(CARD_TABS);
  const balanceKey = `${account.id}:${account.amount}`;
  return (
    <Tabs value={cardTab} onValueChange={changeCardTab} className="gap-4">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="summary" className={TAB}>
          <LayoutList aria-hidden /> {t('accounts.cardTabs.summary')}
        </TabsTrigger>
        <TabsTrigger value="movements" className={TAB}>
          <ListOrdered aria-hidden /> {t('accounts.cardTabs.movements')}
        </TabsTrigger>
        <TabsTrigger value="plans" className={TAB}>
          <CalendarClock aria-hidden /> {t('accounts.cardTabs.plans')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="summary" className="flex flex-col gap-4">
        {summary}
        <CardPeriodSpending key={balanceKey} accountId={account.id} />
      </TabsContent>
      <TabsContent value="movements">
        <CardMovementsTab
          accountId={account.id}
          balanceKey={balanceKey}
          creditCardIds={creditCardIds}
          onChanged={() => router.refresh()}
        />
      </TabsContent>
      <TabsContent value="plans">
        <CardPlansTab
          accountId={account.id}
          onChanged={() => router.refresh()}
        />
      </TabsContent>
    </Tabs>
  );
}
