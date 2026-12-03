import { useTranslations } from 'use-intl';

import type { CategorizeRow } from '@finnit/core/categorize/view';

import { SuggestionPill } from '@/components/categorize/suggestion-pill';
import { TransactionListCard } from '@/components/finance/transaction-card';

/** A movement to categorize: selectable, with where its category came from and the AI's suggestion. */
export function ReviewRow({
  row,
  selected,
  busy,
  onSelectedChange,
  onReview,
}: {
  row: CategorizeRow;
  selected: boolean;
  busy: boolean;
  onSelectedChange: (checked: boolean) => void;
  onReview: (action: 'accept' | 'reject') => void;
}) {
  const tc = useTranslations('categorize');
  const source =
    row.categoryId && row.categorySource && row.categorySource !== 'manual'
      ? ` (${tc(`sources.${row.categorySource}`)})`
      : '';
  return (
    <TransactionListCard
      row={row}
      category={row.selectable ? `${row.category}${source}` : tc('notCategorizable')}
      selectable={row.selectable}
      selected={selected}
      onSelectedChange={onSelectedChange}
      selectLabel={tc('selectRow', { name: row.title })}
      footer={
        row.suggestion ? (
          <SuggestionPill
            label={row.suggestion.label}
            busy={busy}
            onAccept={() => onReview('accept')}
            onReject={() => onReview('reject')}
          />
        ) : undefined
      }
    />
  );
}
