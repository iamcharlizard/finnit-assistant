'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { HandCoins, Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { EmptyState } from '@finnit/ui/components/ui/empty-state';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';
import { toast } from '@finnit/ui/components/ui/toaster';
import { cn } from '@finnit/ui/lib/utils';

import { PageHeader } from '@/components/page-header';
import { DebtInsights } from '@/components/debts/insights/debt-insights';
import { LoansTab } from '@/components/debts/loans-tab';
import { NewDebtDialog } from '@/components/debts/new-debt-dialog/new-debt-dialog';
import type { DebtTab, DebtsScreenData } from '@/lib/debts/load';
import { DEBTS_PATH } from '@finnit/core/debts/view';
import { isLoanTabDebt, type NewDebtKind } from '@finnit/core/debts/types';
import { useLocalizer } from '@/lib/i18n/client';
import { OtherTab } from './tabs/other-tab';
import { SummaryTab } from './tabs/summary-tab';

/**
 * "Deudas", in three tabs: Resumen (everything owed, loans included: totals,
 * charts, card MSI plans and the payoff plan), Préstamos (the loans and
 * their charts) and Tarjetas y otras (each card or other debt). The tab is
 * in the URL (?tab=).
 */
export function DebtsScreen({
  data,
  initialTab,
}: {
  data: DebtsScreenData;
  initialTab: DebtTab;
}) {
  const { view, loansView, insights, loanInsights, categories, plan } = data;
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = React.useState<DebtTab>(initialTab);
  const changeTab = (next: string) => {
    setTab(next as DebtTab);
    // Shareable without a server round trip.
    window.history.replaceState(
      null,
      '',
      next === 'summary' ? pathname : `${pathname}?tab=${next}`,
    );
  };
  const { t } = useLocalizer();
  const [pending, startTransition] = React.useTransition();
  // "Nueva deuda", open on a kind.
  const [creating, setCreating] = React.useState<NewDebtKind | null>(null);

  const refresh = () => startTransition(() => router.refresh());
  // Cards, card purchases in installments and other debts.
  const others = view.debts.filter((d) => !isLoanTabDebt(d.debt));

  function onCreated(id: string, name: string) {
    setCreating(null);
    toast.success(t('debts.toasts.created', { name }));
    router.push(`${DEBTS_PATH}/${id}`);
  }

  const newButton = (
    <Button
      type="button"
      variant="secondary"
      onClick={() => setCreating('institutional')}
    >
      <Plus aria-hidden /> {t('debts.new')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t('debts.title')}
        subtitle={t('debts.subtitle')}
        actions={newButton}
      />

      {view.debts.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title={t('debts.empty.title')}
          description={t('debts.empty.description')}
          action={{
            label: t('debts.new'),
            icon: Plus,
            onClick: () => setCreating('institutional'),
          }}
        />
      ) : null}
      {view.debts.length === 0 && insights.msi.length > 0 ? (
        // Card MSI plans still show (and chart) without any debt.
        <DebtInsights data={insights} today={view.today} />
      ) : null}
      {view.debts.length === 0 ? null : (
        <div
          aria-busy={pending}
          className={cn(
            'flex flex-col gap-8 transition-opacity',
            pending && 'opacity-60',
          )}
        >
          <Tabs value={tab} onValueChange={changeTab}>
            <TabsList className="self-start">
              <TabsTrigger value="summary">
                {t('debts.tabs.summary')}
              </TabsTrigger>
              <TabsTrigger value="loans">
                {t('debts.tabs.loans', { count: loansView.debts.length })}
              </TabsTrigger>
              <TabsTrigger value="other">
                {t('debts.tabs.other', { count: others.length })}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="summary" className="mt-6 flex flex-col gap-8">
              <SummaryTab view={view} insights={insights} plan={plan} />
            </TabsContent>

            <TabsContent value="loans" className="mt-6">
              <LoansTab
                view={loansView}
                insights={loanInsights}
                categories={categories}
                onChanged={refresh}
                empty={
                  <EmptyState
                    icon={HandCoins}
                    title={t('loans.empty.title')}
                    description={t('loans.empty.description')}
                    action={{
                      label: t('loans.new'),
                      icon: Plus,
                      onClick: () => setCreating('institutional'),
                    }}
                  />
                }
              />
            </TabsContent>

            <TabsContent value="other" className="mt-6">
              <OtherTab
                items={others}
                accounts={view.accounts}
                categories={categories}
                today={view.today}
                onChanged={refresh}
                onCreate={() => setCreating('card_installments')}
              />
            </TabsContent>
          </Tabs>
        </div>
      )}

      {creating ? (
        <NewDebtDialog
          initialKind={creating}
          accounts={view.accounts}
          categories={categories}
          today={view.today}
          onClose={() => setCreating(null)}
          onSaved={onCreated}
        />
      ) : null}
    </div>
  );
}
