'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Tabs, TabsContent } from '@finnit/ui/components/ui/tabs';
import { toast } from '@finnit/ui/components/ui/toaster';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { NewDebtDialog } from '@/components/debts/new-debt-dialog/new-debt-dialog';
import { PageHeader } from '@/components/page-header';
import {
  ExpenseDialog,
  type ExpenseDialogSubject,
} from '@/components/recurring/expense-dialog';
import { ExpenseList } from '@/components/recurring/expense-list';
import { RecurringDetailDialog } from '@/components/recurring/recurring-detail-dialog';
import { useSessionUser } from '@/components/session-provider';
import { useRecurringSuggestions } from '@/hooks/use-recurring-suggestions';
import { useLocalizer } from '@/lib/i18n/client';
import type { PaymentsPageData } from '@/lib/payments/load';
import { DEBTS_PATH } from '@finnit/core/debts/view';
import type { ExpenseFilters } from '@finnit/core/recurring/filters';
import type { PaymentFilters } from '@finnit/core/recurring/payment-filters';
import type { PaymentsTab as PaymentsTabValue } from '@finnit/core/recurring/tabs';
import type { ApiRecurringSuggestion } from '@finnit/core/recurring/types';
import type { ExpenseItem } from '@finnit/core/recurring/view';

import { PaymentsTabList } from './components/payments-tab-list';
import { usePaymentsUrlState } from './components/use-payments-url-state';
import { useRecurringActions } from './components/use-recurring-actions';
import { PaymentsTab } from './tabs/payments-tab';
import { SuggestionsTab } from './tabs/suggestions-tab';
import { SummaryTab } from './tabs/summary-tab';

/**
 * "Pagos": what is left to pay with its calendar (folds away) and a filter
 * bar; the recurring expenses (each with its detail); the ones detected in
 * the movements; and the summary of this month and the next ones.
 */
export function PaymentsScreen({
  data,
  initialTab,
  initialExpenseFilters,
  initialPaymentFilters,
}: {
  data: PaymentsPageData;
  initialTab: PaymentsTabValue;
  initialExpenseFilters: ExpenseFilters;
  initialPaymentFilters: PaymentFilters;
}) {
  const router = useRouter();
  const { t } = useLocalizer();
  const { calendar } = data;
  const [, startTransition] = React.useTransition();
  const url = usePaymentsUrlState({
    initialTab,
    initialExpenseFilters,
    initialPaymentFilters,
  });
  const [calendarOpen, setCalendarOpen] = React.useState(true);
  const [dialog, setDialog] = React.useState<ExpenseDialogSubject | null>(null);
  const [detail, setDetail] = React.useState<ExpenseItem | null>(null);
  const [loanFor, setLoanFor] = React.useState<ApiRecurringSuggestion | null>(
    null,
  );
  const suggestions = useRecurringSuggestions(useSessionUser().id);

  const refresh = () => startTransition(() => router.refresh());
  const recurring = useRecurringActions(refresh);

  function editExpense(id: string) {
    const item = data.expenses.find((e) => e.id === id);
    if (item) setDialog({ mode: 'edit', expense: item.expense });
  }

  function onLoanSaved(id: string, name: string) {
    const suggestion = loanFor;
    setLoanFor(null);
    if (suggestion) suggestions.remove(suggestion.fingerprint);
    toast.success(t('recurring.toasts.acceptedAsLoan', { name }));
    router.push(`${DEBTS_PATH}/${id}`);
  }

  function onSaved(changed: boolean, name: string) {
    const subject = dialog;
    setDialog(null);
    if (!changed) {
      toast(t('recurring.toasts.noChanges'));
      return;
    }
    if (subject?.mode === 'suggestion') {
      suggestions.remove(subject.suggestion.fingerprint);
      toast.success(t('recurring.toasts.accepted', { name }));
    } else {
      toast.success(
        t(
          subject?.mode === 'edit'
            ? 'recurring.toasts.updated'
            : 'recurring.toasts.created',
          { name },
        ),
      );
    }
    refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t('pageTitles.payments')}
        subtitle={t('payments.help')}
        actions={
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDialog({ mode: 'create' })}
          >
            <Plus aria-hidden /> {t('payments.actions.new')}
          </Button>
        }
      />

      <Tabs value={url.tab} onValueChange={url.changeTab} className="gap-5">
        <PaymentsTabList
          expenseCount={data.expenses.length}
          suggestions={suggestions.state}
        />

        <TabsContent value="payments" className="flex flex-col gap-4">
          <PaymentsTab
            calendar={calendar}
            filters={url.paymentFilters}
            onFiltersChange={url.changePaymentFilters}
            calendarOpen={calendarOpen}
            onToggleCalendar={() => setCalendarOpen((open) => !open)}
          />
        </TabsContent>

        <TabsContent value="recurring">
          <ExpenseList
            expenses={data.expenses}
            filters={url.expenseFilters}
            onFiltersChange={url.changeExpenseFilters}
            busyId={recurring.busyKey}
            onCreate={() => setDialog({ mode: 'create' })}
            onEdit={(item) => editExpense(item.id)}
            onToggleActive={recurring.toggleActive}
            onDelete={recurring.askDelete}
            onDetail={setDetail}
          />
        </TabsContent>

        <TabsContent value="suggestions">
          <SuggestionsTab
            suggestions={suggestions}
            today={calendar.today}
            onAdd={(suggestion) =>
              setDialog({ mode: 'suggestion', suggestion })
            }
            onLoan={setLoanFor}
          />
        </TabsContent>

        <TabsContent value="summary" className="flex flex-col gap-6">
          <SummaryTab
            summaryData={data.summaryData}
            today={calendar.today}
            filters={url.summaryFilters}
            onFiltersChange={url.setSummaryFilters}
          />
        </TabsContent>
      </Tabs>

      {dialog ? (
        <ExpenseDialog
          subject={dialog}
          accounts={calendar.accounts}
          categories={calendar.categories}
          defaultCurrency={calendar.currency}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
          onSwitchToLoan={
            dialog.mode === 'suggestion'
              ? () => {
                  setLoanFor(dialog.suggestion);
                  setDialog(null);
                }
              : undefined
          }
        />
      ) : null}
      {detail ? (
        <RecurringDetailDialog
          expenseId={detail.id}
          name={detail.name}
          onClose={() => setDetail(null)}
        />
      ) : null}
      {loanFor ? (
        <NewDebtDialog
          fingerprint={loanFor.fingerprint}
          accounts={calendar.accounts}
          categories={calendar.categories}
          today={calendar.today}
          onClose={() => setLoanFor(null)}
          onSaved={onLoanSaved}
        />
      ) : null}
      <ConfirmDialog
        request={recurring.confirm}
        onClose={recurring.closeConfirm}
      />
    </div>
  );
}
