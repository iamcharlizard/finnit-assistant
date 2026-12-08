import { Check, type LucideIcon } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** A row of a menu sheet (Perfil): icon, label, an optional hint, and a check when it's the chosen one. */
export function MenuRow({
  icon,
  label,
  hint,
  selected,
  onPress,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
  tone?: 'danger';
}) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-chip px-3 active:bg-accent"
    >
      <Icon icon={icon} color={tone === 'danger' ? '--expense' : '--on-surface-variant'} />
      <TwView className="min-w-0 flex-1">
        <Text weight="medium" className={cn('text-base', tone === 'danger' ? 'text-expense' : 'text-on-background')}>
          {label}
        </Text>
        {hint ? <Text className="text-xs text-on-surface-variant">{hint}</Text> : null}
      </TwView>
      {selected ? <Icon icon={Check} size={18} color="--brand-ink" /> : null}
    </TwPressable>
  );
}
