import * as React from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { TwPressable, TwView } from '../../../lib/tw';
import { useElevation } from '../../../theme/theme-root';
import { Icon } from '../../ui/icon';
import { Text } from '../../ui/text';
import { DIAL, EASE } from './geometry';
import type { BottomNavAction } from './types';

/** One shortcut of the "+" menu: flies out to (x, y) while `open`. */
export function DialAction({
  action,
  index,
  count,
  open,
  x,
  y,
  onPress,
}: {
  action: BottomNavAction;
  index: number;
  count: number;
  open: boolean;
  x: number;
  y: number;
  onPress: () => void;
}) {
  const elevation = useElevation();
  // Out one after another; back in the reverse order.
  const delay = open ? index * 40 : (count - 1 - index) * 25;
  const shown = useDerivedValue(() =>
    withDelay(delay, withTiming(open ? 1 : 0, { duration: 300, easing: EASE })),
  );
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [
      { translateX: x * shown.value },
      { translateY: y * shown.value },
      { scale: 0.3 + 0.7 * shown.value },
    ],
  }));
  return (
    <Animated.View
      pointerEvents={open ? 'box-none' : 'none'}
      style={[styles.action, style]}
    >
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={action.label}
        onPress={onPress}
        className="items-center gap-2 active:scale-90"
      >
        {/* --popover is opaque in every palette (--surface is not in Glass). */}
        <TwView
          className="items-center justify-center rounded-full border border-glass-border bg-popover"
          style={[{ width: DIAL, height: DIAL }, elevation]}
        >
          <Icon icon={action.icon} size={28} color={action.tone} />
        </TwView>
        {/* Light text: the backdrop is dark in light and dark mode alike. */}
        <Text
          weight="medium"
          numberOfLines={1}
          className="text-xs text-white"
          style={styles.dialLabel}
        >
          {action.label}
        </Text>
      </TwPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: {
    position: 'absolute',
    top: -DIAL / 2,
    left: -56,
    width: 112,
    alignItems: 'center',
  },
  dialLabel: { textShadowColor: 'rgba(0, 0, 0, 0.4)', textShadowRadius: 4 },
});
