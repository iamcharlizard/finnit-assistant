'use client';

import { useTranslations } from 'next-intl';

import { Label } from '@finnit/ui/components/ui/label';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@finnit/ui/components/ui/toggle-group';

import type { CardPlanBalance } from '@finnit/core/debts/card-installments';

/**
 * A running purchase on a manual card: "¿Lo que falta ya está en el saldo
 * de la tarjeta?" (Sí, ya está / No, agrégalo), so it isn't counted twice.
 */
export function CardBalanceQuestion({
  value,
  onChange,
  missing,
}: {
  value: CardPlanBalance | null;
  onChange: (value: CardPlanBalance) => void;
  /** Saving without an answer. */
  missing: boolean;
}) {
  const t = useTranslations('debts.cardBalance');
  return (
    <fieldset className="flex flex-col gap-2">
      <Label className="px-1">{t('question')}</Label>
      <ToggleGroup
        type="single"
        value={value ?? ''}
        onValueChange={(next) => {
          if (next === 'included' || next === 'add') onChange(next);
        }}
        aria-label={t('question')}
        className="flex-wrap"
      >
        <ToggleGroupItem value="included">{t('included')}</ToggleGroupItem>
        <ToggleGroupItem value="add">{t('add')}</ToggleGroupItem>
      </ToggleGroup>
      <p className="px-1 text-xs text-on-surface-variant">{t('hint')}</p>
      {missing ? (
        <p role="alert" className="px-1 text-[13px] text-expense">
          {t('errors.required')}
        </p>
      ) : null}
    </fieldset>
  );
}
