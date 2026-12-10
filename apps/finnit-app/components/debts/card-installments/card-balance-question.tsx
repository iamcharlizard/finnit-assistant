import { useTranslations } from 'use-intl';

import type { CardPlanBalance } from '@finnit/core/debts/card-installments';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

/**
 * A running purchase on a manual card: "¿Lo que falta ya está en el saldo
 * de la tarjeta?" (Sí, ya está / No, agrégalo), so it isn't counted twice.
 */
export function CardBalanceQuestion({
  value,
  onChange,
  error,
}: {
  value: CardPlanBalance | null;
  onChange: (value: CardPlanBalance) => void;
  error?: string;
}) {
  const t = useTranslations('debts.cardBalance');
  return (
    <TwView className="gap-2">
      <Text weight="medium" className="px-1 text-sm">
        {t('question')}
      </Text>
      <ToggleGroup<CardPlanBalance>
        accessibilityLabel={t('question')}
        options={[
          { value: 'included', label: t('included') },
          { value: 'add', label: t('add') },
        ]}
        value={value}
        onValueChange={onChange}
      />
      <Text className="px-1 text-xs text-on-surface-variant">{t('hint')}</Text>
      {error ? (
        <Text accessibilityRole="alert" className="px-1 text-xs text-expense">
          {error}
        </Text>
      ) : null}
    </TwView>
  );
}
