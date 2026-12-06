import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ChevronRight } from 'lucide-react-native';

import type { CardPeriodView } from '@finnit/core/accounts/card-period';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

const tabular = { fontVariant: ['tabular-nums' as const] };

/** "Pagos a meses": the installments of purchases in installments this cut-off bills; each opens its purchase. */
export function InstallmentsTab({ period }: { period: CardPeriodView }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const tp = useTranslations('cards.period');
  const router = useRouter();
  const plans = period.split?.plans ?? [];
  if (plans.length === 0) {
    return <Text className="px-1 text-sm text-on-surface-variant">{t('installmentsEmpty')}</Text>;
  }
  return (
    <TwView className="gap-3">
      <TwView className="flex-row items-baseline justify-between gap-3 px-1">
        <Text className="flex-1 text-xs text-on-surface-variant">{t('installmentsHint')}</Text>
        {period.split ? (
          <Text weight="bold" className="text-sm" style={tabular} accessibilityLabel={`${tp('installmentsInCycle')}: ${period.split.installments}`}>
            {period.split.installments}
          </Text>
        ) : null}
      </TwView>
      {plans.map((plan) => (
        <TwPressable
          key={`${plan.debtId}:${plan.label}`}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: '/planning/debts/[id]', params: { id: plan.debtId } })}
          className="flex-row items-center gap-3 rounded-2xl border border-glass-border bg-surface p-3.5 active:bg-accent"
        >
          <TwView className="flex-1 gap-0.5">
            <Text weight="medium" className="text-sm" numberOfLines={2}>
              {plan.label}
            </Text>
            {plan.left ? <Text className="text-xs text-on-surface-variant">{plan.left}</Text> : null}
          </TwView>
          <Text weight="bold" className="text-sm" style={tabular}>
            {plan.amount}
          </Text>
          <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
        </TwPressable>
      ))}
    </TwView>
  );
}
