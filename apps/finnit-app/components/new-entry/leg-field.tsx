import { useTranslations } from 'use-intl';

import { maskMergeSide, toMergeSide } from '@finnit/core/duplicates/view';
import type { ApiTransaction } from '@finnit/core/finance/types';
import { NEW_LEG, legChoice } from '@finnit/core/transfers/legs';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ChoiceRow } from '@/components/loan-links/choice-row';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

/** "Ya existe en Mi Cuenta" (the web's LegField): use a recorded movement as that side. */
export function LegField({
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
  const { hidden } = useAmountsVisibility();
  const chosen = legChoice(candidates, picked) ?? NEW_LEG;
  return (
    <TwView
      accessibilityRole="radiogroup"
      accessibilityLabel={t('existing', { account })}
      className="gap-2 rounded-xl border border-glass-border p-3"
    >
      <Text weight="medium" className="text-sm">
        {t('existing', { account })}
      </Text>
      <Text className="text-xs text-on-surface-variant">{t('hint')}</Text>
      {candidates.map((candidate) => {
        const loaded = toMergeSide(candidate, l);
        const side = hidden ? maskMergeSide(loaded) : loaded;
        return (
          <ChoiceRow
            key={candidate.id}
            selected={chosen === candidate.id}
            title={`${t('use')}: ${side.title}`}
            meta={[side.date, side.origin].join(' · ')}
            amount={side.amount}
            onPress={() => onPick(candidate.id)}
          />
        );
      })}
      <ChoiceRow
        selected={chosen === NEW_LEG}
        title={t('new')}
        onPress={() => onPick(NEW_LEG)}
      />
    </TwView>
  );
}
