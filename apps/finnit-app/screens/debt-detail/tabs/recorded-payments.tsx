import { useTranslations } from 'use-intl';

import { Trash2 } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Card } from '@finnit/ui-native/components/ui/card';
import { InfoHint } from '@finnit/ui-native/components/ui/info-hint';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import type { DebtDetailView } from '../use-debt-detail';

/** The payments made; those made before Finnit can be removed. */
export function RecordedPayments({ view, onDeletePayment }: { view: DebtDetailView; onDeletePayment: (paymentId: string) => void }) {
  const t = useTranslations('debts.detail');
  const l = useLocalizer();
  return (
    <TwView className="gap-2">
      <TwView className="flex-row items-center gap-2">
        <Text accessibilityRole="header" weight="bold" className="text-base">
          {t('paymentsTitle')}
        </Text>
        <InfoHint label={t('paymentsTitle')} text={t('paymentsHint')} closeLabel={l.t('common.close')} />
      </TwView>
      <Card className="gap-1">
        {view.payments.length === 0 ? (
          <Text className="text-sm text-on-surface-variant">{t('paymentsEmpty')}</Text>
        ) : (
          view.payments.map((payment, index) => (
            <TwView key={payment.id} className={cn('flex-row items-center justify-between gap-3 py-2', index > 0 && 'border-t border-glass-border')}>
              <TwView className="min-w-0 flex-1">
                <Text className="text-sm">{payment.dateLabel}</Text>
                <Text className="text-xs text-on-surface-variant">{t(payment.isHistorical ? 'historical' : 'counted')}</Text>
              </TwView>
              <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
                {payment.amount}
              </Text>
              {payment.isHistorical ? (
                <Button size="icon-sm" variant="ghost" icon={Trash2} label={t('deletePayment')} onPress={() => onDeletePayment(payment.id)} />
              ) : null}
            </TwView>
          ))
        )}
      </Card>
    </TwView>
  );
}
