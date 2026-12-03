'use client';

import { useTranslations } from 'next-intl';

import { RadioOption } from '@finnit/ui/components/ui/radio-option';

import { toMergeSide } from '@finnit/core/duplicates/view';
import type { ApiTransaction } from '@finnit/core/finance/types';
import { NEW_LEG, legChoice } from '@finnit/core/transfers/legs';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "Ya existe en Mi Cuenta": movements of that side already recorded with
 * this amount. Using one makes it that side instead of creating a copy;
 * the only match comes chosen.
 */
export function TransferLegField({
  account,
  candidates,
  picked,
  onPick,
}: {
  account: string;
  candidates: ApiTransaction[];
  picked: string | undefined;
  onPick: (id: string) => void;
}) {
  const t = useTranslations('newEntry.transferLegs');
  const l = useLocalizer();
  const chosen = legChoice(candidates, picked) ?? NEW_LEG;
  return (
    <div
      role="radiogroup"
      aria-label={t('existing', { account })}
      className="flex flex-col gap-2 rounded-xl border border-glass-border p-3"
    >
      <p className="text-sm font-medium text-on-background">
        {t('existing', { account })}
      </p>
      <p className="text-xs text-on-surface-variant">{t('hint')}</p>
      {candidates.map((candidate) => {
        const side = toMergeSide(candidate, l);
        return (
          <RadioOption
            key={candidate.id}
            selected={chosen === candidate.id}
            title={`${t('use')}: ${side.title}`}
            meta={[side.amount, side.date, side.origin].join(' · ')}
            onSelect={() => onPick(candidate.id)}
          />
        );
      })}
      <RadioOption
        selected={chosen === NEW_LEG}
        title={t('new')}
        meta=""
        onSelect={() => onPick(NEW_LEG)}
      />
    </div>
  );
}
