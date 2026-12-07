import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import type { PayableOption } from '@finnit/core/recurring/pay';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/**
 * "Parece el pago de Netflix · 9 dic" under the name: the scheduled payment
 * the form picked in "Es el pago de…" by itself, with a way to undo it.
 */
export function PaymentSuggestion({ option, onUndo }: { option: PayableOption; onUndo: () => void }) {
  const t = useTranslations('newEntry');
  return (
    <TwView className="flex-row items-center gap-2 px-1">
      <Icon icon={CalendarCheck} size={14} color="--brand-ink" />
      <Text className="flex-1 text-xs text-on-surface-variant">{t('paymentSuggested', { payment: option.label })}</Text>
      <TwPressable accessibilityRole="button" hitSlop={8} onPress={onUndo}>
        <Text weight="medium" className="text-xs text-brand-ink">
          {t('paymentSuggestedUndo')}
        </Text>
      </TwPressable>
    </TwView>
  );
}
