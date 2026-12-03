import { useTranslations } from 'use-intl';
import {
  ChevronRight,
  Landmark,
  PencilLine,
  type LucideIcon,
} from 'lucide-react-native';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

const CHOICES: readonly { mode: 'bank' | 'manual'; icon: LucideIcon }[] = [
  { mode: 'bank', icon: Landmark },
  { mode: 'manual', icon: PencilLine },
];

/** "Agregar cuenta"'s first step: connect the bank or add the account by hand. */
export function AccountKindChoices({
  onConnectBank,
  onManual,
}: {
  onConnectBank: () => void;
  onManual: () => void;
}) {
  const tc = useTranslations('accounts.addChoice');
  return (
    <TwView className="gap-3 pb-2">
      {CHOICES.map(({ mode: choice, icon }) => (
        <TwPressable
          key={choice}
          accessibilityRole="button"
          onPress={() => (choice === 'bank' ? onConnectBank() : onManual())}
          className="flex-row items-center gap-4 rounded-input border border-input bg-surface p-4 active:bg-accent"
        >
          <TwView className="size-11 items-center justify-center rounded-xl bg-brand-10">
            <Icon icon={icon} size={20} color="--brand-ink" />
          </TwView>
          <TwView className="flex-1 gap-0.5">
            <TwView className="flex-row flex-wrap items-center gap-2">
              <Text weight="bold" className="text-sm">
                {tc(`${choice}.title`)}
              </Text>
              {choice === 'bank' ? (
                <TwView className="rounded-full bg-income-10 px-2 py-0.5">
                  <Text className="text-[11px] text-income">
                    {tc('bank.badge')}
                  </Text>
                </TwView>
              ) : null}
            </TwView>
            <Text className="text-[13px] text-on-surface-variant">
              {tc(`${choice}.description`)}
            </Text>
          </TwView>
          <Icon icon={ChevronRight} size={20} color="--on-surface-variant" />
        </TwPressable>
      ))}
    </TwView>
  );
}
