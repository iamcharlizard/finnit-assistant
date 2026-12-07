import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { CardPeriodMovementsView } from '@finnit/core/accounts/card-movements';
import { fullDate } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { appHref } from '@/lib/nav/app-href';

import { DayGroups } from '../components/day-groups';

const tabular = { fontVariant: ['tabular-nums' as const] };

/** "Movimientos": the cycle's charges by date and what was spent and paid in it. */
export function MovementsTab({ view, previousDue }: { view: CardPeriodMovementsView; previousDue: string | null }) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const tm = useTranslations('accounts.cardMovements');
  const l = useLocalizer();
  const router = useRouter();
  const figures = [
    { label: tm('count'), value: String(view.count), className: '' },
    { label: tm('spent'), value: view.spent, className: 'text-expense' },
    { label: tm('paidIn'), value: view.paidIn, className: 'text-income' },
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
      {previousDue ? (
        <Text className="px-1 text-xs text-on-surface-variant">
          {t('previousNote', { date: fullDate(previousDue, l.locale) })}
        </Text>
      ) : null}
      <DayGroups groups={view.groups} empty={tm('empty')} />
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
