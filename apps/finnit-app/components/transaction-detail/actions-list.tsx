import type { LucideIcon } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

export interface DetailAction {
  key: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

/**
 * The movement's actions inside its detail, under a heading: every one but
 * "Editar", deleting last (after a line) and in red.
 */
export function ActionsList({
  title,
  actions,
}: {
  title: string;
  actions: DetailAction[];
}) {
  if (actions.length === 0) return null;
  return (
    <TwView className="gap-2">
      <Text
        weight="medium"
        className="px-1 text-[11px] uppercase tracking-[0.15em] text-on-surface-variant"
      >
        {title}
      </Text>
      <TwView className="overflow-hidden rounded-[20px] border border-outline bg-surface">
        {actions.map((action, index) => (
          <TwPressable
            key={action.key}
            accessibilityRole="button"
            accessibilityState={{ disabled: action.disabled }}
            disabled={action.disabled}
            onPress={action.run}
            className={cn(
              'min-h-[52px] flex-row items-center gap-3 px-4 active:bg-track',
              index > 0 && 'border-t border-outline',
              action.disabled && 'opacity-50',
            )}
          >
            <Icon
              icon={action.icon}
              size={18}
              color={action.destructive ? '--expense' : '--on-surface-variant'}
            />
            <Text
              weight="medium"
              className={cn('text-base', action.destructive && 'text-expense')}
            >
              {action.label}
            </Text>
          </TwPressable>
        ))}
      </TwView>
    </TwView>
  );
}
