'use client';

import { HandCoins, Plus } from 'lucide-react';

import { EmptyState } from '@finnit/ui/components/ui/empty-state';

import { DebtList } from '@/components/debts/debt-list';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import type { DebtItem } from '@finnit/core/debts/view';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "Tarjetas y otras": cards, card purchases in installments and other
 * debts, or a way to add the first one.
 */
export function OtherTab({
  items,
  accounts,
  categories,
  today,
  onChanged,
  onCreate,
}: {
  items: DebtItem[];
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
  onChanged: () => void;
  onCreate: () => void;
}) {
  const { t } = useLocalizer();
  if (items.length === 0) {
    return (
      <EmptyState
        icon={HandCoins}
        title={t('debts.otherEmpty.title')}
        description={t('debts.otherEmpty.description')}
        action={{ label: t('debts.newOther'), icon: Plus, onClick: onCreate }}
      />
    );
  }
  return (
    <DebtList
      items={items}
      accounts={accounts}
      categories={categories}
      today={today}
      onChanged={onChanged}
    />
  );
}
