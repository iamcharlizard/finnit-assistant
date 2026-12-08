import * as React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';

import { DEFAULT_SCHEDULE_FILTERS, maskChargeScheduleView, type ScheduleFilters } from '@finnit/core/debts/charge-schedule-view';
import { maskLoanDetailView } from '@finnit/core/debts/detail-view';
import { isCardInstallments, isLoanContainer } from '@finnit/core/debts/types';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import type { MenuAction } from '@/components/shell/actions-menu';
import { Screen } from '@/components/shell/screen';
import { StickyGroup } from '@/components/shell/sticky';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { emitTransactionsChanged } from '@/lib/transactions/events';

import { DebtSheets, type DebtSheet } from './components/debt-sheets';
import { DebtSummaryCard } from './components/debt-summary-card';
import { PurchaseSheets, type Panel } from './components/purchase-sheets';
import { RowSheets, type RowAction } from './components/row-sheets';
import type { ScheduleRowHandlers } from './components/schedule-rows';
import { AmortizationTab } from './tabs/amortization-tab';
import { DetailsTab } from './tabs/details-tab';
import { LentTab } from './tabs/lent-tab';
import { PaymentsTab } from './tabs/payments-tab';
import { useDebtDeletes } from './use-debt-deletes';
import { useDebtDetail } from './use-debt-detail';

type Tab = 'details' | 'amortization' | 'lent' | 'payments';

/**
 * One debt (the web's /planning/debts/[id]): what's left on top (its "⋮"
 * pays it, adds a purchase or deletes it), then tabs that stay under the header while
 * the rest scrolls: its details (editable), its payments (filters, one "⋮"
 * per payment: pay, move, link, what it covers…), each purchase or amount
 * as a card (its payments, edit, remove) and the payments made. The screen
 * settles with the summary whole or scrolled away, like the accounts' deck.
 */
export function DebtDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  const [tab, setTab] = React.useState<Tab>('details');
  const [filters, setFilters] = React.useState<ScheduleFilters>(DEFAULT_SCHEDULE_FILTERS);
  const [snapTo, setSnapTo] = React.useState<number | undefined>(undefined);
  const [rowAction, setRowAction] = React.useState<RowAction | null>(null);
  const [sheet, setSheet] = React.useState<DebtSheet | null>(null);
  const [panel, setPanel] = React.useState<Panel | null>(null);
  // A purchase just added: its payments open once it shows up.
  const [openNewFrom, setOpenNewFrom] = React.useState<Set<string> | null>(null);
  const today = todayKey();
  const detail = useDebtDetail(id, today);
  const { loading, error, refreshing, refresh } = detail;
  // "Ocultar montos": the page and its sheets show masked figures (inputs keep what is typed).
  const { hidden } = useAmountsVisibility();
  const view = React.useMemo(() => (detail.view && hidden ? maskLoanDetailView(detail.view) : detail.view), [detail.view, hidden]);
  const chargeViews = React.useMemo(
    () => (hidden ? new Map([...detail.chargeViews].map(([key, value]) => [key, maskChargeScheduleView(value)] as const)) : detail.chargeViews),
    [detail.chargeViews, hidden],
  );

  // Reloads this screen too (it listens) and the lists that show movements.
  const changed = (message: string) => {
    toast.success(message);
    emitTransactionsChanged(null);
  };
  const { askDeleteCharge, askDeletePayment, askDeleteDebt } = useDebtDeletes(changed);

  const debt = view?.debt;
  const personal = debt?.loanType === 'personal';
  const cardPurchase = debt ? isCardInstallments(debt) : false;
  const container = debt ? isLoanContainer(debt) : false;
  const isLoan = debt?.kind === 'loan';
  const purchase = debt?.loanType === 'purchase_financing';

  // Set while rendering (React's "adjust state when data changes"): the
  // purchase showed up in the reloaded debt.
  const added = openNewFrom && debt ? debt.charges.find((c) => !openNewFrom.has(c.id)) : undefined;
  if (added) {
    setOpenNewFrom(null);
    // Only a purchase paid in installments has payments to adjust.
    if (added.installments) setPanel({ kind: 'charge', chargeId: added.id });
  }

  const tabs: { value: Tab; label: string }[] = view
    ? [
        { value: 'details', label: t('tabsShort.details') },
        ...(personal ? [] : [{ value: 'amortization' as const, label: t('tabsShort.amortization') }]),
        ...(container ? [{ value: 'lent' as const, label: `${t(personal ? 'tabsShort.lentPersonal' : 'tabsShort.lentPurchase')} (${view.lent.length})` }] : []),
        // A personal loan's "Pagos" holds its schedule and its payments made
        // (picked inside the tab); the others' list only the payments made.
        { value: 'payments', label: personal ? t('tabsShort.amortization') : `${t('tabsShort.payments')} (${view.payments.length})` },
      ]
    : [];
  const shown: Tab = tabs.some((option) => option.value === tab) ? tab : 'details';

  const handlers: ScheduleRowHandlers = {
    cardPurchase,
    personal,
    onPay: (row) => setSheet({ kind: 'pay', row }),
    onAction: setRowAction,
    onParts: (row) => setPanel({ kind: 'parts', rowKey: row.key }),
  };

  const summaryActions: MenuAction[] = view
    ? [
        ...(isLoan && !cardPurchase && !view.paidOff
          ? [{ key: 'pay', label: l.t('debts.card.pay'), icon: 'banknote' as const, onPress: () => setSheet({ kind: 'pay' }) }]
          : []),
        ...(isLoan && !cardPurchase && container
          ? [{ key: 'add', label: t(purchase ? 'addPurchase' : 'addCharge'), icon: 'plus' as const, onPress: () => setSheet({ kind: 'charge' }) }]
          : []),
        { key: 'delete', label: l.t('debts.delete.confirm'), icon: 'trash' as const, destructive: true, onPress: () => askDeleteDebt(id, view.name) },
      ]
    : [];

  return (
    <Screen
      title={view?.name ?? t('back')}
      back
      withBottomNav={false}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
      snapTo={snapTo}
    >
      {view && debt ? (
        <TwView className="gap-4">
          <DebtSummaryCard view={view} actions={summaryActions} />

          {/* The tabs and what they show: the screen settles at their top
              (summary whole or gone), and they stick while it scrolls. */}
          <TwView onLayout={(event) => setSnapTo(event.nativeEvent.layout.y)}>
            <StickyGroup
              className="gap-4"
              heading={
                <TwView className="rounded-full bg-popover">
                  <Segmented options={tabs} value={shown} onValueChange={setTab} accessibilityLabel={view.name} />
                </TwView>
              }
            >
              {shown === 'details' ? (
                <DetailsTab view={view} cardPurchase={cardPurchase} onEdit={isLoan ? () => setSheet({ kind: 'edit' }) : undefined} />
              ) : null}
              {shown === 'amortization' ? <AmortizationTab view={view} filters={filters} onFilters={setFilters} handlers={handlers} /> : null}
              {shown === 'lent' ? (
                <LentTab
                  view={view}
                  personal={personal}
                  chargeViews={chargeViews}
                  onAdd={() => setSheet({ kind: 'charge' })}
                  onPayments={(chargeId) => setPanel({ kind: 'charge', chargeId })}
                  onEdit={(charge) => setSheet({ kind: 'charge', charge })}
                  onDelete={askDeleteCharge}
                />
              ) : null}
              {shown === 'payments' ? (
                <PaymentsTab view={view} personal={personal} handlers={handlers} onDeletePayment={askDeletePayment} />
              ) : null}
            </StickyGroup>
          </TwView>

          <DebtSheets
            sheet={sheet}
            view={view}
            container={container}
            chargeViews={chargeViews}
            today={today}
            onClose={() => setSheet(null)}
            onChanged={changed}
            onChargeAdded={() => setOpenNewFrom(new Set(debt.charges.map((c) => c.id)))}
          />
          <PurchaseSheets panel={panel} onPanel={setPanel} view={view} chargeViews={chargeViews} onChanged={changed} />
          <RowSheets
            action={rowAction}
            debt={debt}
            view={view}
            today={today}
            onAction={setRowAction}
            onClose={() => setRowAction(null)}
            onChanged={changed}
          />
        </TwView>
      ) : null}
    </Screen>
  );
}
