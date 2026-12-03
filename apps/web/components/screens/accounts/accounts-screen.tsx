'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Landmark } from 'lucide-react';

import { cn } from '@finnit/ui/lib/utils';

import { AccountsOverview } from '@/components/accounts/accounts-overview';
import { AddAccountWizard } from '@/components/accounts/add-account-wizard';
import { EmptyState } from '@/components/finance/empty-state';
import { PageHeader } from '@/components/page-header';
import { useSessionUser } from '@/components/session-provider';
import type { AccountsData } from '@/lib/accounts/load';
import { accountsHref } from '@finnit/core/accounts/href';
import { AccountDialogs } from './components/account-dialogs';
import { AccountDetailBody } from './components/account-detail-body';
import { AccountDetailHeading } from './components/account-detail-heading';
import { AccountStackPanel } from './components/account-stack-panel';
import { AccountsHeader } from './components/accounts-header';
import { useAccountActions } from './components/use-account-actions';
import { useAccountsNavigation } from './components/use-accounts-navigation';

/**
 * "Cuentas y tarjetas": every account as a stack of cards on the left and the
 * selected one's figures, actions and movements on the right. `focused`
 * (/accounts/<id>) shows only that account, across the whole width.
 */
export function AccountsScreen({
  data,
  openWizard = null,
  focused = false,
}: {
  data: AccountsData;
  /**
   * Opened from a link: "Agrégala manualmente" (/accounts?add=1) or
   * "Conectar banco" (/accounts?add=bank).
   */
  openWizard?: 'manual' | 'bank' | null;
  focused?: boolean;
}) {
  const user = useSessionUser();
  const t = useTranslations();
  const router = useRouter();
  const [wizardStart, setWizardStart] = React.useState<
    'choose' | 'manual' | 'bank' | null
  >(openWizard ?? null);
  const [dialog, setDialog] = React.useState<'balance' | 'edit' | null>(null);
  const { accounts, detail, timeline, showArchived, archivedCount } = data;
  // The day stays when another account is chosen.
  const day = timeline && !timeline.isToday ? timeline.day : null;
  const selected = detail?.account ?? null;
  const creditCardIds = React.useMemo(
    () =>
      accounts
        .filter((a) => a.type === 'credit' && !a.archived)
        .map((a) => a.id),
    [accounts],
  );

  const { pending, activeId, navigate, showDay, selectAccount } =
    useAccountsNavigation({
      selectedId: selected?.id ?? null,
      showArchived,
      day,
      focused,
    });

  // Back to the list with this account (and day) selected.
  const listHref = accountsHref({
    account: selected?.id,
    archived: showArchived || Boolean(selected?.archived),
    day,
  });
  const actions = useAccountActions({
    account: selected,
    day,
    focused,
    listHref,
    onUpdateBalance: () => setDialog('balance'),
    onEdit: () => setDialog('edit'),
  });

  const stack = (
    <AccountStackPanel
      accounts={accounts}
      activeId={activeId}
      holderName={user.name}
      onSelect={selectAccount}
    />
  );

  function closeWizard() {
    setWizardStart(null);
    // A bank connected inside it brings new accounts.
    router.refresh();
    // Drop ?add=1 so a refresh doesn't open it again.
    if (openWizard) {
      router.replace(
        accountsHref({ account: selected?.id, archived: showArchived }),
        { scroll: false },
      );
    }
  }

  const header = focused ? null : (
    <AccountsHeader
      count={accounts.length}
      showArchived={showArchived}
      archivedCount={archivedCount}
      onArchived={(archived) => navigate(selected?.id, archived)}
      onAdd={() => setWizardStart('choose')}
    />
  );

  const wizard = wizardStart ? (
    <AddAccountWizard
      existingNames={data.existingNames}
      holderName={user.name}
      start={wizardStart}
      onClose={closeWizard}
      onCreated={(id) => {
        setWizardStart(null);
        router.push(accountsHref({ account: id, archived: showArchived }), {
          scroll: false,
        });
        router.refresh();
      }}
    />
  ) : null;

  if (!selected && data.overview) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <div className="grid gap-8 @3xl:grid-cols-[360px_minmax(0,1fr)] @3xl:items-start">
          {stack}
          <div
            aria-busy={pending}
            className={cn(
              'min-w-0 transition-opacity',
              pending && 'opacity-60',
            )}
          >
            <AccountsOverview
              overview={data.overview}
              onDay={(next) => navigate(null, showArchived, next)}
              onSelect={selectAccount}
            />
          </div>
        </div>
        {wizard}
      </div>
    );
  }

  if (!detail || !selected) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <EmptyState
          icon={Landmark}
          title={t('accounts.emptyTitle')}
          description={t('accounts.emptyDescription')}
          action={{
            onClick: () => setWizardStart('bank'),
            label: t('common.connectBank'),
          }}
        />
        {wizard}
      </div>
    );
  }

  const subtitle = [
    selected.label !== selected.name ? selected.name : null,
    selected.bankName,
    selected.last4 ? `•${selected.last4}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-6">
      {focused ? (
        <PageHeader
          title={selected.label}
          subtitle={subtitle || undefined}
          back={{ href: listHref, label: t('accounts.focus.back') }}
        />
      ) : (
        header
      )}

      <div
        className={cn(
          'grid gap-8',
          !focused && '@3xl:grid-cols-[360px_minmax(0,1fr)] @3xl:items-start',
        )}
      >
        {focused ? null : stack}

        <section
          aria-labelledby="account-detail-title"
          aria-busy={pending}
          className={cn(
            'flex min-w-0 flex-col gap-4 transition-opacity',
            pending && 'opacity-60',
          )}
        >
          <AccountDetailHeading
            account={selected}
            subtitle={subtitle}
            focused={focused}
            timeline={timeline}
            actions={actions}
            onDay={showDay}
          />
          <AccountDetailBody
            detail={detail}
            timeline={timeline}
            creditUsage={data.creditUsage}
            focused={focused}
            cardHref={accountsHref({
              account: selected.id,
              archived: false,
              day,
              focused: true,
            })}
            creditCardIds={creditCardIds}
            onDay={showDay}
          />
        </section>
      </div>

      <AccountDialogs
        account={selected}
        holderName={user.name}
        showArchived={showArchived}
        open={dialog}
        onClose={() => setDialog(null)}
      />
      {wizard}
    </div>
  );
}
