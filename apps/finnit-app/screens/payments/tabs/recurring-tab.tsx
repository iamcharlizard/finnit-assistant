import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Repeat, SearchX } from 'lucide-react-native';

import { accountOptions, applyExpenseFilters, kindOptions, type ExpenseFilters } from '@finnit/core/recurring/filters';
import type { ExpenseItem } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

import { ExpenseCard } from '@/components/recurring/expense-card';
import { ExpenseFiltersBar } from '@/components/recurring/expense-filters';
import type { ExpenseFormSubject } from '@/components/recurring/expense-form-sheet';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import type { RecurringActions } from '../use-recurring-actions';

/** Recurrentes: the recurring expenses, filtered, with their actions. */
export function RecurringTab({
  expenses,
  filters,
  onFiltersChange,
  actions,
  onForm,
}: {
  expenses: ExpenseItem[];
  filters: ExpenseFilters;
  onFiltersChange: (next: ExpenseFilters) => void;
  actions: RecurringActions;
  onForm: (subject: ExpenseFormSubject) => void;
}) {
  const t = useTranslations();
  const tp = useTranslations('payments');
  const l = useLocalizer();
  const router = useRouter();

  const kinds = kindOptions(expenses, (kind) => t(`finance.recurringKinds.${kind}`));
  const accounts = accountOptions(expenses, t('calendar.summary.noAccount'), l.locale);
  const shown = applyExpenseFilters(expenses, filters, l.locale);

  if (expenses.length === 0) {
    return (
      <EmptyState
        icon={Repeat}
        title={t('recurring.list.emptyTitle')}
        description={t('recurring.list.emptyDescription')}
        action={{ label: tp('actions.new'), onPress: () => onForm({ mode: 'create' }) }}
      />
    );
  }

  return (
    <TwView className="gap-4">
      <ExpenseFiltersBar filters={filters} onChange={onFiltersChange} kinds={kinds} accounts={accounts} count={shown.length} />
      {shown.length === 0 ? (
        <EmptyState icon={SearchX} title={t('recurring.list.emptyFiltered')} />
      ) : (
        <TwView className="gap-3">
          {shown.map((item) => (
            <ExpenseCard
              key={item.id}
              item={item}
              busy={actions.busyKey === item.id}
              onOpen={() => router.push({ pathname: '/payments/[expenseId]', params: { expenseId: item.id } })}
              onEdit={() => onForm({ mode: 'edit', expense: item.expense })}
              onToggleActive={() => void actions.toggleActive(item)}
              onDelete={() => actions.confirmDelete(item)}
            />
          ))}
        </TwView>
      )}
    </TwView>
  );
}
