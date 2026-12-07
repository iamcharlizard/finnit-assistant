import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { CardPeriodMovementsView } from '@finnit/core/accounts/card-movements';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { appHref } from '@/lib/nav/app-href';

import { DayGroups } from '../components/day-groups';

const tabular = { fontVariant: ['tabular-nums' as const] };

/** "Gastos": the cycle's charges by day, how many and what they add up to. Payments have their own tab. */
export function MovementsTab({ view }: { view: CardPeriodMovementsView }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const tm = useTranslations('accounts.cardMovements');
  const router = useRouter();
  const figures = [
    { label: t('chargesCount'), value: String(view.chargesCount), className: '' },
    { label: t('chargesTotal'), value: view.spent, className: 'text-expense' },
  ];
  return (
    <TwView className="gap-4">
      <TwView className="flex-row gap-3 rounded-[20px] bg-surface p-4">
        {figures.map((f) => (
          <TwView key={f.label} className="flex-1">
            <Text className="text-xs text-on-surface-variant">{f.label}</Text>
            <Text weight="bold" className={`text-sm ${f.className}`} style={tabular}>
              {f.value}
            </Text>
          </TwView>
        ))}
      </TwView>
      <DayGroups groups={view.charges} empty={t('chargesEmpty')} />
      {view.truncated ? (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          label={tm('seeAll')}
          onPress={() => router.navigate(appHref(view.historyHref))}
        />
      ) : null}
    </TwView>
  );
}
