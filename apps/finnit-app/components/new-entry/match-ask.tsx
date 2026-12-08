import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import type { PayableOption } from '@finnit/core/recurring/pay';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useMaskMoney } from '@/lib/privacy/use-masked';

/**
 * After saving an expense that looks like a pending payment: "¿Es el pago
 * de Netflix?". Yes (the footer's button) links it; no just closes.
 */
export function MatchAsk({
  option,
  busy,
  error,
  onNo,
}: {
  option: PayableOption;
  busy: boolean;
  error: string | null;
  onNo: () => void;
}) {
  const t = useTranslations('newEntry.matchAsk');
  const maskMoney = useMaskMoney();
  return (
    <TwView className="gap-4">
      <TwView className="flex-row items-start gap-3 rounded-2xl bg-brand-10 p-4">
        <Icon icon={CalendarCheck} size={20} color="--brand-ink" />
        <Text className="flex-1 text-sm">
          {t('description', { name: option.name, date: option.dateLabel, amount: maskMoney(option.amountLabel) })}
        </Text>
      </TwView>
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-expense">
          {error}
        </Text>
      ) : null}
      <Button variant="outline" label={t('no')} onPress={onNo} disabled={busy} className="w-full" />
    </TwView>
  );
}
