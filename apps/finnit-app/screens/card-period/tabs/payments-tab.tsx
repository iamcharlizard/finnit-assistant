import { useTranslations } from 'use-intl';

import type { CardPeriodMovementsView } from '@finnit/core/accounts/card-movements';
import { fullDate } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { DayGroups } from '../components/day-groups';

const tabular = { fontVariant: ['tabular-nums' as const] };

/**
 * "Pagos al periodo": what paid the cycle between its cut-off and its due
 * date (what "Pagado" adds up). A running cycle has none yet.
 */
export function PaymentsTab({
  view,
  open,
  statementDate,
  paymentDueDate,
}: {
  view: CardPeriodMovementsView;
  open: boolean;
  /** YYYY-MM-DD */
  statementDate: string;
  paymentDueDate: string;
}) {
  const t = useTranslations('accounts.cardPeriodMovements');
  const l = useLocalizer();
  if (open) {
    return (
      <Text className="px-1 text-sm text-on-surface-variant">
        {t('paymentsOpen', { date: fullDate(statementDate, l.locale) })}
      </Text>
    );
  }
  return (
    <TwView className="gap-3">
      <TwView className="flex-row items-baseline justify-between gap-3 px-1">
        <Text accessibilityRole="header" weight="bold" className="text-base">
          {t('payments')}
        </Text>
        <Text weight="bold" className="text-sm text-income" style={tabular}>
          {view.paymentsTotal}
        </Text>
      </TwView>
      <Text className="px-1 text-xs text-on-surface-variant">
        {t('paymentsHint', { date: fullDate(paymentDueDate, l.locale) })}
      </Text>
      <DayGroups groups={view.payments} empty={t('paymentsEmpty')} />
    </TwView>
  );
}
