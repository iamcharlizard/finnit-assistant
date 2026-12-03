'use client';

import { useTranslations } from 'next-intl';

import { cn } from '@finnit/ui/lib/utils';

import {
  AccountActions,
  type AccountAction,
} from '@/components/accounts/account-actions';
import {
  AccountStatusBadge,
  ExcludedFromTotalBadge,
} from '@/components/accounts/account-status-badge';
import { BalanceDayNav } from '@/components/accounts/balance-day';
import type { BalanceTimeline } from '@finnit/core/accounts/balance-history';
import type { AccountSummary } from '@finnit/core/accounts/view';
import type { DayKey } from '@finnit/core/finance/dates';

function AccountBadges({ account }: { account: AccountSummary }) {
  return (
    <>
      <AccountStatusBadge
        linked={account.linked}
        archived={account.archived}
        defaultCash={account.defaultCash}
      />
      {account.includedInTotal ? null : <ExcludedFromTotalBadge />}
    </>
  );
}

/**
 * The selected account's title, badges and actions, then the day it shows
 * with the actions as buttons (wide screens).
 */
export function AccountDetailHeading({
  account,
  subtitle,
  focused,
  timeline,
  actions,
  onDay,
}: {
  account: AccountSummary;
  subtitle: string;
  focused: boolean;
  timeline: BalanceTimeline | null;
  actions: AccountAction[];
  onDay: (day: DayKey | null) => void;
}) {
  const t = useTranslations();
  return (
    <>
      {/* Phones: the "…" menu beside the title. Wide: the buttons go in
          the toolbar below (on the account's own page the title is in
          the top bar, so this row goes away). */}
      <div
        className={cn(
          'flex items-start justify-between gap-3 px-1',
          focused && '@3xl:hidden',
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="account-detail-title"
              className={cn(
                'truncate text-xl font-bold text-on-background',
                // The page title already says it.
                focused && 'sr-only',
              )}
            >
              {account.label}
            </h2>
            <AccountBadges account={account} />
          </div>
          {subtitle && !focused ? (
            <p className="truncate text-sm text-on-surface-variant">
              {subtitle}
            </p>
          ) : null}
        </div>
        <AccountActions
          display="menu"
          accountLabel={account.label}
          actions={actions}
        />
      </div>
      {account.archived ? (
        <p className="px-1 text-xs text-on-surface-variant">
          {t('accounts.archive.archivedNote')}
        </p>
      ) : null}

      {/* Wide: the day on the left and the actions on the right; on the
          account's own page the day is centred (a 1fr·auto·1fr grid: the
          middle column stays centred while the sides fit). */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3',
          focused && '@3xl:grid @3xl:grid-cols-[1fr_auto_1fr]',
        )}
      >
        {focused ? (
          <span className="hidden justify-self-start gap-2 px-1 @3xl:inline-flex">
            <AccountBadges account={account} />
          </span>
        ) : null}
        {timeline ? (
          <BalanceDayNav timeline={timeline} onDay={onDay} />
        ) : (
          <span />
        )}
        <AccountActions
          display="buttons"
          accountLabel={account.label}
          actions={actions}
          className={cn(focused && '@3xl:flex-nowrap @3xl:justify-self-end')}
        />
      </div>
    </>
  );
}
