import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Card } from '@finnit/ui-native/components/ui/card';
import { InfoHint } from '@finnit/ui-native/components/ui/info-hint';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { ScheduleRows, type ScheduleRowHandlers } from '../components/schedule-rows';
import type { DebtDetailView } from '../use-debt-detail';

/** A personal loan's scheduled payments (its recurring payment's schedule). */
export function ScheduledPayments({ view, handlers }: { view: DebtDetailView; handlers: ScheduleRowHandlers }) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  return (
    <TwView className="gap-2">
      <TwView className="flex-row items-center gap-2">
        <Text accessibilityRole="header" weight="bold" className="text-base">
          {t('scheduledTitle')}
        </Text>
        <InfoHint label={t('scheduledTitle')} text={t('scheduledHint')} closeLabel={l.t('common.close')} />
      </TwView>
      <Card className="gap-0 py-2">
        <ScheduleRows rows={view.schedule} {...handlers} />
      </Card>
    </TwView>
  );
}
