'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import { AccountMovements } from '@/components/accounts/account-movements';
import { AccountStats } from '@/components/accounts/account-stats';
import {
  BalanceDayStats,
  HistoricalNotice,
} from '@/components/accounts/balance-day';
import { CreditUsageCard } from '@/components/accounts/credit-usage-card';
import { InTotalSwitch } from '@/components/accounts/in-total-switch';
import type { BalanceTimeline } from '@finnit/core/accounts/balance-history';
import type { CreditUsageView } from '@finnit/core/accounts/credit-usage';
import type { AccountDetail } from '@finnit/core/accounts/view';
import type { DayKey } from '@finnit/core/finance/dates';
import { AccountBalanceChart } from './account-balance-chart';
import { CardDetailTabs } from './card-detail-tabs';

/**
 * The selected account's figures (or the chosen past day's), its balance by
 * day and its latest movements; a credit card's tabs on its own page.
 */
export function AccountDetailBody({
  detail,
  timeline,
  creditUsage,
  focused,
  cardHref,
  creditCardIds,
  onDay,
}: {
  detail: AccountDetail;
  timeline: BalanceTimeline | null;
  creditUsage: CreditUsageView | null;
  focused: boolean;
  /** The card's own page. */
  cardHref: string;
  creditCardIds: string[];
  onDay: (day: DayKey | null) => void;
}) {
  const t = useTranslations();
  const account = detail.account;
  const stats =
    timeline && !timeline.isToday ? (
      <>
        <HistoricalNotice timeline={timeline} onToday={() => onDay(null)} />
        <BalanceDayStats timeline={timeline} />
      </>
    ) : (
      <AccountStats detail={detail} usage={creditUsage} />
    );
  const usage = creditUsage ? <CreditUsageCard usage={creditUsage} /> : null;
  const chart = timeline ? (
    <AccountBalanceChart
      timeline={timeline}
      currency={account.currency}
      onDay={onDay}
    />
  ) : null;

  if (account.type !== 'credit') {
    return (
      <>
        {stats}
        {chart}
        <AccountMovements
          rows={detail.recent}
          historyHref={detail.historyHref}
          dayLabel={timeline && !timeline.isToday ? timeline.dayLabel : null}
        />
        {/* "Efectivo" has no "Editar", where the others change it. */}
        {account.defaultCash ? (
          <InTotalSwitch
            key={String(account.includedInTotal)}
            accountId={account.id}
            included={account.includedInTotal}
          />
        ) : null}
      </>
    );
  }
  if (focused) {
    return (
      <CardDetailTabs
        account={account}
        creditCardIds={creditCardIds}
        summary={
          <>
            {stats}
            {usage}
            {chart}
          </>
        }
      />
    );
  }
  // In the list only its figures; periods, movements and purchases in
  // installments are on the card's own page.
  return (
    <>
      {stats}
      {usage}
      <Button asChild variant="outline" className="self-start">
        <Link href={cardHref}>
          {t('accounts.cardSummary.openDetail')} <ArrowRight aria-hidden />
        </Link>
      </Button>
    </>
  );
}
