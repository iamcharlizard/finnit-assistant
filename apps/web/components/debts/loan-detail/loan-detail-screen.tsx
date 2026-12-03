'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Banknote, Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@finnit/ui/components/ui/tabs';
import { cn } from '@finnit/ui/lib/utils';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { PageHeader } from '@/components/page-header';
import { useTransactionDrawer } from '@/components/transaction-detail/transaction-drawer';
import {
  buildChargeScheduleView,
  DEFAULT_SCHEDULE_FILTERS,
  type ChargeScheduleView,
  type ScheduleFilters,
} from '@finnit/core/debts/charge-schedule-view';
import { isCardInstallments } from '@finnit/core/debts/types';
import { DEBTS_PATH, LOANS_PATH } from '@finnit/core/debts/view';
import type { LoanDetailData } from '@/lib/debts/load';
import { useLocalizer } from '@/lib/i18n/client';
import { CardPurchaseNote } from './components/card-purchase-note';
import { LoanDialogs } from './components/loan-dialogs';
import { LoanProgress } from './components/loan-progress';
import { AmortizationTab } from './tabs/amortization-tab';
import { DetailsTab } from './tabs/details-tab';
import { LentTab } from './tabs/lent-tab';
import { PaymentsTab } from './tabs/payments-tab';
import { useLoanActions } from './use-loan-actions';
import { useLoanDialogs } from './use-loan-dialogs';

/**
 * One loan: what is left on top, then tabs: its details (editable), the
 * amortization table (paid, open and projected payments; not for personal
 * loans), each amount lent (personal loans and purchase financing,
 * editable), and the payments: scheduled ones for personal loans bought in
 * installments, the bank movements that look like its payments and those
 * already made.
 */
export function LoanDetailScreen({ data }: { data: LoanDetailData }) {
  const { view, today, loanSchedule } = data;
  const debt = view.debt;
  const router = useRouter();
  const l = useLocalizer();
  const { t } = l;
  const td = useTranslations('debts.detail');
  const [pending, startTransition] = React.useTransition();
  const [tab, setTab] = React.useState('details');
  const [filters, setFilters] = React.useState<ScheduleFilters>(
    DEFAULT_SCHEDULE_FILTERS,
  );
  const personal = debt.loanType === 'personal';
  // A card purchase in installments: the card bills it, no charges.
  const cardPurchase = isCardInstallments(debt);
  // Personal loans and purchase financing list each amount in its own tab.
  const lentTab = personal || debt.loanType === 'purchase_financing';
  const drawer = useTransactionDrawer();

  const refresh = () => startTransition(() => router.refresh());
  const dialogs = useLoanDialogs(debt);
  const actions = useLoanActions(data, refresh);
  const openMovement = (transactionId: string) =>
    drawer.open(transactionId, { onChange: refresh });

  // Each purchase's payments (those paid in installments), by its id.
  const chargeViews = React.useMemo(
    () =>
      new Map<string, ChargeScheduleView>(
        debt.charges
          .filter((c) => c.installments)
          .map((c) => [
            c.id,
            buildChargeScheduleView(debt, c, loanSchedule, { today }, l),
          ]),
      ),
    [debt, loanSchedule, today, l],
  );

  const subtitle = [
    view.lenderName,
    debt.loanType
      ? t(`debts.loanTypes.${debt.loanType}`)
      : t(`debts.kinds.${debt.kind}`),
  ]
    .filter(Boolean)
    .join(' · ');
  const isLoan = debt.kind === 'loan' && !cardPurchase;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={view.name}
        subtitle={subtitle}
        back={
          isLoan
            ? { href: LOANS_PATH, label: td('backLoans') }
            : { href: `${DEBTS_PATH}?tab=other`, label: td('back') }
        }
        actions={
          <div className="flex gap-2">
            {isLoan ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => dialogs.setAdding(true)}
              >
                <Plus aria-hidden />{' '}
                {debt.loanType === 'purchase_financing'
                  ? td('addPurchase')
                  : td('addCharge')}
              </Button>
            ) : null}
            {view.paidOff || cardPurchase ? null : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => dialogs.setPaying({})}
              >
                <Banknote aria-hidden /> {t('debts.card.pay')}
              </Button>
            )}
          </div>
        }
      />

      <div
        aria-busy={pending}
        className={cn(
          'flex flex-col gap-6 transition-opacity',
          pending && 'opacity-60',
        )}
      >
        <LoanProgress
          share={view.paidShare}
          outstanding={view.outstanding}
          historicalPaid={view.historicalPaid}
          lender={view.lenderName}
          next={
            view.paidOff
              ? t('debts.card.paidOff')
              : view.next
                ? td(view.next.overdue ? 'nextOverdue' : 'next', {
                    date: view.next.dateLabel,
                    amount: view.next.amountLabel,
                  })
                : td('noNext')
          }
        />

        {cardPurchase ? (
          <CardPurchaseNote
            transactionId={debt.purchaseTransactionId}
            onOpen={openMovement}
          />
        ) : null}

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="self-start">
            <TabsTrigger value="details">{td('tabs.details')}</TabsTrigger>
            {personal ? null : (
              <TabsTrigger value="amortization">
                {td('tabs.amortization')}
              </TabsTrigger>
            )}
            {lentTab ? (
              <TabsTrigger value="lent">
                {td(personal ? 'tabs.lentPersonal' : 'tabs.lentPurchase')} (
                {view.lent.length})
              </TabsTrigger>
            ) : null}
            <TabsTrigger value="payments">
              {td('tabs.payments')}
              {view.payments.length > 0 ? ` (${view.payments.length})` : ''}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="flex flex-col gap-6">
            <DetailsTab
              data={data}
              showCharges={!lentTab}
              busy={actions.busy}
              onSaved={refresh}
              onDeleteCharge={actions.askDeleteCharge}
            />
          </TabsContent>

          {lentTab ? (
            <TabsContent value="lent" className="flex flex-col gap-3">
              <LentTab
                rows={view.lent}
                schedules={chargeViews}
                personal={personal}
                busy={actions.busy}
                onAdd={() => dialogs.setAdding(true)}
                onPayments={(chargeId) =>
                  dialogs.setPanel({ kind: 'charge', chargeId })
                }
                onEdit={dialogs.setAdding}
                onDelete={actions.askDeleteCharge}
              />
            </TabsContent>
          ) : null}

          {personal ? null : (
            <TabsContent value="amortization" className="flex flex-col gap-3">
              <AmortizationTab
                view={view}
                filters={filters}
                onFilters={setFilters}
                dialogs={dialogs}
                onOpenMovement={openMovement}
                cardPurchase={cardPurchase}
              />
            </TabsContent>
          )}

          <TabsContent value="payments" className="flex flex-col gap-6">
            <PaymentsTab
              view={view}
              personal={personal}
              actions={actions}
              dialogs={dialogs}
              onOpenMovement={openMovement}
            />
          </TabsContent>
        </Tabs>
      </div>

      <LoanDialogs
        data={data}
        dialogs={dialogs}
        chargeViews={chargeViews}
        refresh={refresh}
      />
      <ConfirmDialog request={actions.confirm} onClose={actions.closeConfirm} />
    </div>
  );
}
