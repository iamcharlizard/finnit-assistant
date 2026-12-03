import * as React from 'react';
import type { LucideIcon } from 'lucide-react-native';

import { TwPressable } from '../../../lib/tw';
import { TourTarget } from '../../tour/tour-target';
import { Icon } from '../../ui/icon';

/**
 * A round tab or "Más" button of the bar, a tour stop (`tourId`). Pressing
 * it closes the "+" menu first (`onPress` runs after `onClose`).
 */
export function NavButton({
  tourId,
  role,
  label,
  icon,
  active,
  onClose,
  onPress,
}: {
  tourId: string;
  role: 'tab' | 'button';
  label: string;
  icon: LucideIcon;
  active: boolean;
  onClose: () => void;
  onPress: () => void;
}) {
  return (
    <TourTarget id={tourId}>
      <TwPressable
        accessibilityRole={role}
        accessibilityLabel={label}
        accessibilityState={role === 'tab' ? { selected: active } : undefined}
        onPress={() => {
          onClose();
          onPress();
        }}
        className="size-14 items-center justify-center rounded-full active:scale-90"
      >
        <Icon
          icon={icon}
          size={28}
          color={active ? '--brand-ink' : '--on-surface-variant'}
        />
      </TwPressable>
    </TourTarget>
  );
}
