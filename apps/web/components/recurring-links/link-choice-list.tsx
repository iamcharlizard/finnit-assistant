'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';

import { ChoiceOption } from '@/components/loan-links/choice-option';
import type { RecurringLinkRow } from '@finnit/core/recurring/links';

/** One group of recurring expenses to link to (suggested or the rest). */
export function LinkChoiceList({
  title,
  items,
  picked,
  proposedId,
  onPick,
}: {
  title: string;
  items: RecurringLinkRow[];
  picked: string | null;
  /** The best match: marked "propuesto" when it's among the suggested. */
  proposedId: string | null | undefined;
  onPick: (id: string) => void;
}) {
  const t = useTranslations('transaction.linkRecurring');
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-1 text-xs font-semibold tracking-wide text-on-surface-variant uppercase">
        {title}
      </h3>
      <div role="radiogroup" aria-label={title} className="flex flex-col gap-2">
        {items.map((row) => (
          <ChoiceOption
            key={row.id}
            selected={picked === row.id}
            title={row.name}
            meta={row.detail}
            badges={
              row.id === proposedId && row.suggested ? (
                <Badge variant="brand">{t('proposed')}</Badge>
              ) : null
            }
            disabled={row.disabled}
            onSelect={() => onPick(row.id)}
          />
        ))}
      </div>
    </section>
  );
}
