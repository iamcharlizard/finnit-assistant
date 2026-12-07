'use client';

import { useTranslations } from 'next-intl';

import { TabsList, TabsTrigger } from '@finnit/ui/components/ui/tabs';

import type { LoanDetailTab } from '../use-loan-tabs';

/** The loan page's tab buttons, with counts where they help. */
export function LoanTabList({
  tabs,
  personal,
  lentCount,
  paymentsCount,
}: {
  tabs: readonly LoanDetailTab[];
  personal: boolean;
  lentCount: number;
  paymentsCount: number;
}) {
  const td = useTranslations('debts.detail');
  const label = (tab: LoanDetailTab): string => {
    switch (tab) {
      case 'details':
        return td('tabs.details');
      case 'amortization':
        return td('tabs.amortization');
      case 'lent':
        return `${td(personal ? 'tabs.lentPersonal' : 'tabs.lentPurchase')} (${lentCount})`;
      case 'scheduled':
        return td('tabs.scheduled');
      case 'payments':
        return paymentsCount > 0
          ? `${td('tabs.payments')} (${paymentsCount})`
          : td('tabs.payments');
    }
  };
  return (
    <TabsList className="self-start">
      {tabs.map((tab) => (
        <TabsTrigger key={tab} value={tab}>
          {label(tab)}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
