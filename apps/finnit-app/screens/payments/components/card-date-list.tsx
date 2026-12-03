import { CalendarClock, CreditCard } from 'lucide-react-native';

import { shortDate } from '@finnit/core/finance/dates';
import type { Locale } from '@finnit/core/i18n/locales';
import type { CardDateItem } from '@finnit/core/recurring/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** The cards' cut-off and due dates in the period shown (above the payments). */
export function CardDateList({ items, locale }: { items: CardDateItem[]; locale: Locale }) {
  return (
    <TwView className="gap-2">
      {items.map((item) => (
        <TwView key={item.id} className="flex-row items-center gap-3 rounded-card border border-outline bg-surface px-4 py-3">
          <TwView className="size-9 items-center justify-center rounded-xl bg-brand-10">
            <Icon icon={item.kind === 'payment' ? CalendarClock : CreditCard} size={18} color="--brand-ink" />
          </TwView>
          <TwView className="flex-1">
            <Text weight="medium" className="text-sm">
              {item.label}
            </Text>
            <Text className="text-xs text-on-surface-variant">{shortDate(item.day, locale)}</Text>
          </TwView>
        </TwView>
      ))}
    </TwView>
  );
}
