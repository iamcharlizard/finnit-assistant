import type * as React from 'react';
import { View } from 'react-native';
import { Button, Divider, Host, Image, Menu } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  contentShape,
  disabled,
  frame,
  rotationEffect,
  shapes,
} from '@expo/ui/swift-ui/modifiers';

import { useAppTheme, useToken } from '@finnit/ui-native/theme/theme-root';

/** An SF Symbol name, as @expo/ui's Button takes it. */
type SFSymbol = NonNullable<React.ComponentProps<typeof Button>['systemImage']>;

export interface MenuAction {
  key: string;
  label: string;
  /** SF Symbol shown next to the label. */
  icon: SFSymbol;
  onPress: () => void;
  /** Red, after a separator (deleting). */
  destructive?: boolean;
  disabled?: boolean;
}

const SIZE = 40;

/**
 * A "⋮" button that opens iOS's own menu (UIMenu, through SwiftUI) with an
 * item's actions: the regular ones first, then the destructive ones in red
 * after a separator. Taps on it don't reach the card around it.
 */
export function ActionsMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const { scheme } = useAppTheme();
  const color = useToken('--on-surface-variant');
  if (actions.length === 0) return null;
  const regular = actions.filter((action) => !action.destructive);
  const destructive = actions.filter((action) => action.destructive);
  const item = (action: MenuAction) => (
    <Button
      key={action.key}
      label={action.label}
      systemImage={action.icon}
      role={action.destructive ? 'destructive' : 'default'}
      onPress={action.onPress}
      modifiers={action.disabled ? [disabled(true)] : undefined}
    />
  );
  return (
    // Claims the touch so the card's own press doesn't fire under the menu.
    <View onStartShouldSetResponder={() => true} style={{ width: SIZE, height: SIZE }}>
      <Host style={{ width: SIZE, height: SIZE }} colorScheme={scheme}>
        <Menu
          label={
            <Image
              systemName="ellipsis"
              size={18}
              color={color}
              modifiers={[
                rotationEffect(90),
                frame({ width: SIZE, height: SIZE }),
                contentShape(shapes.rectangle()),
                accessibilityLabel(label),
              ]}
            />
          }
        >
          {regular.map(item)}
          {regular.length > 0 && destructive.length > 0 ? <Divider /> : null}
          {destructive.map(item)}
        </Menu>
      </Host>
    </View>
  );
}
