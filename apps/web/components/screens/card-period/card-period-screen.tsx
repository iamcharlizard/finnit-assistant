'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Tabs, TabsContent } from '@finnit/ui/components/ui/tabs';

import { CardPeriodSummary } from '@/components/accounts/card-period-summary';
import { PageHeader } from '@/components/page-header';
import { useStickyTops } from '@/components/sticky/use-sticky-tops';
import { useUrlTab } from '@/components/use-url-tab';
import type { CardPeriodData } from '@/lib/accounts/card-period-load';
import { CARD_PERIOD_TABS } from '@finnit/core/accounts/card-period-tabs';
import { PeriodToolbar } from './components/period-toolbar';
import { InstallmentsTab } from './tabs/installments-tab';
import { MovementsTab } from './tabs/movements-tab';
import { PaymentsTab } from './tabs/payments-tab';

/**
 * One credit card cycle (/accounts/<id>/periods/<cut-off>), opened from
 * "Ir a detalles del periodo": its summary with "Pagar este periodo", and
 * in tabs (?tab=) its charges ("Gastos"; the tab keeps the value
 * `movements`), the payments made to it after the cut-off and the
 * installments it bills.
 *
 * Like the history, the page scrolls in the window and only the lists
 * move: the header, the tabs with the open tab's figures (PeriodToolbar)
 * and, from @4xl, the summary beside them stick (useStickyTops), and each
 * day's title sticks under the toolbar. Narrower, the summary sits above
 * the tabs and scrolls away, so the list keeps room.
 */
export function CardPeriodScreen({ data }: { data: CardPeriodData }) {
  const t = useTranslations();
  const root = React.useRef<HTMLDivElement>(null);
  useStickyTops(root);
  const [tab, changeTab] = useUrlTab(CARD_PERIOD_TABS);
  return (
    <div ref={root} className="flex flex-col gap-6">
      <PageHeader
        title={t('accounts.cardPeriodMovements.title', {
          range: data.period.range,
        })}
        subtitle={data.accountLabel}
        back={{ href: data.backHref, label: data.accountLabel }}
      />
      <div className="grid gap-6 @4xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)] @4xl:items-start">
        <div className="@4xl:sticky @4xl:top-[var(--sticky-top,6rem)]">
          <CardPeriodSummary
            period={data.period}
            compact
            payLabel={t('cards.period.payThis')}
          />
        </div>
        <Tabs value={tab} onValueChange={changeTab} className="min-w-0 gap-4">
          <PeriodToolbar tab={tab} data={data} />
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
