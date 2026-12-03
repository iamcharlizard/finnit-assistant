'use client';

import { useTranslations } from 'next-intl';

import { RadioOption } from '@finnit/ui/components/ui/radio-option';

import { toMergeSide } from '@finnit/core/duplicates/view';
import type { ApiTransaction } from '@finnit/core/finance/types';
import { useLocalizer } from '@/lib/i18n/client';

/** "Marcar como duplicado", first step: which record is the other copy. */
export function MergePickStep({
  candidates,
  otherId,
  onPick,
  failed,
}: {
  /** Null while loading. */
  candidates: ApiTransaction[] | null;
  otherId: string | null;
  onPick: (id: string) => void;
  /** Loading failed (the error shows below). */
  failed: boolean;
}) {
  const l = useLocalizer();
  const td = useTranslations('duplicates.dialog');
  if (candidates === null && !failed) {
    return (
      <p className="text-sm text-on-surface-variant">{l.t('common.loading')}</p>
    );
  }
  if (!candidates) return null;
  if (candidates.length === 0) {
    return <p className="text-sm text-on-surface-variant">{td('none')}</p>;
  }
  return (
    <div
      role="radiogroup"
      aria-label={td('pick')}
      className="flex flex-col gap-2"
    >
      <p className="text-sm font-medium text-on-background">{td('pick')}</p>
      {candidates.map((candidate) => {
        const side = toMergeSide(candidate, l);
        return (
          <RadioOption
            key={candidate.id}
            selected={candidate.id === otherId}
            title={side.title}
            meta={[side.amount, side.date, side.origin, side.category].join(
              ' · ',
            )}
            onSelect={() => onPick(candidate.id)}
          />
        );
      })}
    </div>
  );
}
