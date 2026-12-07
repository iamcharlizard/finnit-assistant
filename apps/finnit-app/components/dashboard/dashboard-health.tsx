import * as React from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import { ChevronRight, CloudOff } from 'lucide-react-native';

import { buildHealthCard, FINANCIAL_HEALTH_QUERY, type ApiFinancialHealth } from '@finnit/core/health/view';
import { FinancialHealthChart } from '@finnit/ui-native/components/finance/financial-health-chart';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { InfoHint } from '@finnit/ui-native/components/ui/info-hint';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useAdvisorFormat } from '@/lib/advisor/use-advisor-format';
import { useFeature } from '@/lib/features/features-provider';

/**
 * Inicio's financial health card (`financialHealth`, no AI; its own request
 * so a failure never breaks the dashboard). Online only: without a
 * connection it keeps the value it had in memory, or says it needs one.
 * The factors open in an InfoHint; with the advisor on, tapping the card
 * opens it.
 */
/** `refreshKey`: bumped by the dashboard's refresh (pull, a movement changed). */
export function DashboardHealth({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations();
  const router = useRouter();
  const advisor = useFeature('advisor');
  const format = useAdvisorFormat();
  const [{ data, fetching, error }, reexecute] = useQuery<{ financialHealth: ApiFinancialHealth }>({
    query: FINANCIAL_HEALTH_QUERY,
  });
  const reload = React.useCallback(() => reexecute({ requestPolicy: 'network-only' }), [reexecute]);
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
  }, [refreshKey, reload]);

  const card = React.useMemo(
    () => (data ? buildHealthCard(data.financialHealth, format) : null),
    [data, format],
  );

  if (!card) {
    if (fetching) {
      return (
        <TwView className="items-center gap-4 rounded-2xl border border-glass-border bg-glass p-5">
          <Skeleton width="40%" height={16} className="self-start" />
          <Skeleton width={140} height={140} radius={70} />
          <Skeleton width="70%" height={12} />
        </TwView>
      );
    }
    if (!error) return null;
    return (
      <TwPressable
        accessibilityRole="button"
        onPress={reload}
        className="flex-row items-center gap-3 rounded-2xl border border-glass-border bg-glass p-4"
      >
        <Icon icon={CloudOff} size={18} color="--on-surface-variant" />
        <TwView className="flex-1">
          <Text weight="medium" className="text-sm">
            {t('health.title')}
          </Text>
          <Text className="text-xs text-on-surface-variant">{t('advisor.healthCard.unavailable')}</Text>
        </TwView>
      </TwPressable>
    );
  }

  const factors = card.factors.map((f) => `${f.name}: ${f.value} · ${f.statusLabel}${f.hint ? ` — ${f.hint}` : ''}`);
  const open = advisor ? () => router.push('/advisor') : undefined;

  return (
    <TwView className="gap-2">
      <TwPressable
        accessibilityRole={open ? 'button' : undefined}
        accessibilityHint={open ? t('health.openAdvisor') : undefined}
        disabled={!open}
        onPress={open}
        className="active:opacity-80"
      >
        <FinancialHealthChart percentage={card.percentage} label={card.label} rating={card.rating} caption={card.caption} />
      </TwPressable>
      <TwView className="flex-row items-center gap-2 px-1">
        <InfoHint label={t('advisor.healthCard.factors')} items={factors} closeLabel={t('advisor.blocks.close')} />
        <Text className="flex-1 text-xs text-on-surface-variant" numberOfLines={2}>
          {card.topLever ?? t('advisor.healthCard.factors')}
        </Text>
        {open ? (
          <TwPressable accessibilityRole="link" onPress={open} className="flex-row items-center gap-0.5 active:opacity-60">
            <Text weight="medium" className="text-xs text-brand-ink">
              {t('health.openAdvisor')}
            </Text>
            <Icon icon={ChevronRight} size={14} color="--brand-ink" />
          </TwPressable>
        ) : null}
      </TwView>
    </TwView>
  );
}
