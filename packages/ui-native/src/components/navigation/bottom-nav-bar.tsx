import * as React from 'react';
import {
  StyleSheet,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Ellipsis, Plus } from 'lucide-react-native';

import { BAR_PAD, HOLE_CY } from '@finnit/core/ui/bottom-nav-geometry';

import { TwPressable, TwView } from '../../lib/tw';
import { useElevation, useToken } from '../../theme/theme-root';
import { TourTarget } from '../tour/tour-target';
import { Icon } from '../ui/icon';
import { DialAction } from './bottom-nav-bar/dial-action';
import { DialBackdrop } from './bottom-nav-bar/dial-backdrop';
import {
  BAR_HEIGHT,
  BAR_PATH,
  BAR_WIDTH,
  EASE,
  GAP,
  MAX_ACTIONS,
  SIDE_ROOM,
  SLOT,
  SLOT_LEFT,
  TAB,
  dialSpot,
} from './bottom-nav-bar/geometry';
import { NavButton } from './bottom-nav-bar/nav-button';
import type { BottomNavAction, BottomNavTab } from './bottom-nav-bar/types';

export type { BottomNavAction, BottomNavTab };

/** Space the bar takes at the bottom (without the safe area): screens pad their content by it. */
export const BOTTOM_NAV_SPACE = BAR_HEIGHT + 12 + 16;

interface BottomNavBarProps {
  /** Three tabs: two before the "+", one after. */
  tabs: [BottomNavTab, BottomNavTab, BottomNavTab];
  more: { label: string; active: boolean; onPress: () => void };
  /** The "+" shortcuts (up to six, in rows of three from the "+" up). */
  actions: BottomNavAction[];
  addLabel: string;
  closeLabel: string;
  /** For screen readers: the bar's name. */
  label: string;
}

/**
 * @finnit/ui's AppBottomNav for React Native: a floating solid pill with
 * three tabs and "Más", and a round "+" that sticks out of its middle and
 * fans out the shortcuts. A highlight slides under the active tab.
 * Render it over the screens (it fills the screen with `box-none`, so the
 * backdrop can dim everything while the menu is open).
 */
export function BottomNavBar({
  tabs,
  more,
  actions,
  addLabel,
  closeLabel,
  label,
}: BottomNavBarProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [open, setOpen] = React.useState(false);
  const close = () => setOpen(false);
  // Solid (not translucent): --popover is opaque in every palette.
  const fill = useToken('--popover');
  const glassBorder = useToken('--glass-border');
  const elevation = useElevation();
  const dark = useColorScheme() === 'dark';
  const step = Math.min(screenWidth * 0.28, 112);
  // Narrow screens (or a large display size): shrink the whole bar to fit.
  const scale = Math.min(1, (screenWidth - 2 * SIDE_ROOM) / BAR_WIDTH);

  const slots = [tabs[0], tabs[1], null, tabs[2]];
  const tabSlot = slots.findIndex((tab) => tab?.active);
  const activeSlot = tabSlot >= 0 ? tabSlot : more.active ? 4 : -1;

  const highlightX = useDerivedValue(() =>
    withTiming(SLOT_LEFT[Math.max(0, activeSlot)]!, {
      duration: 300,
      easing: EASE,
    }),
  );
  const highlightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: highlightX.value }],
    opacity: withTiming(activeSlot < 0 ? 0 : 1, { duration: 200 }),
  }));
  const progress = useDerivedValue(() =>
    withTiming(open ? 1 : 0, { duration: 300, easing: EASE }),
  );
  const plusStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 135}deg` }],
  }));

  // Each button is a tour stop: `nav-<key>`, `nav-add` and `nav-more`.
  const tab = (item: BottomNavTab) => (
    <NavButton
      key={item.key}
      tourId={`nav-${item.key}`}
      role="tab"
      label={item.label}
      icon={item.icon}
      active={item.active}
      onClose={close}
      onPress={item.onPress}
    />
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <DialBackdrop
        open={open}
        progress={progress}
        dark={dark}
        closeLabel={closeLabel}
        onClose={close}
      />

      <View
        pointerEvents="box-none"
        accessibilityLabel={label}
        style={[
          styles.bar,
          {
            bottom:
              Math.max(12, insets.bottom) - (BAR_HEIGHT * (1 - scale)) / 2,
            left: (screenWidth - BAR_WIDTH) / 2,
            width: BAR_WIDTH,
            height: BAR_HEIGHT,
            transform: [{ scale }],
          },
        ]}
      >
        <View
          style={[StyleSheet.absoluteFill, styles.shadow, elevation]}
          pointerEvents="none"
        />
        <Svg
          width={BAR_WIDTH}
          height={BAR_HEIGHT}
          viewBox={`0 0 ${BAR_WIDTH} ${BAR_HEIGHT}`}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Path d={BAR_PATH} fill={fill} stroke={glassBorder} strokeWidth={1} />
        </Svg>
        <TwView
          className="flex-1 flex-row items-center p-2"
          style={{ gap: GAP, margin: 1 }}
        >
          <Animated.View
            pointerEvents="none"
            style={[styles.highlight, highlightStyle]}
          >
            <TwView className="size-14 rounded-full bg-primary-15 dark:bg-primary-20" />
          </Animated.View>
          {tab(tabs[0])}
          {tab(tabs[1])}
          <View style={{ width: SLOT }} />
          {tab(tabs[2])}
          <NavButton
            tourId="nav-more"
            role="button"
            label={more.label}
            icon={Ellipsis}
            active={more.active}
            onClose={close}
            onPress={more.onPress}
          />
        </TwView>

        {/* The "+" and its shortcuts, centered on the bar's top edge. */}
        <View pointerEvents="box-none" style={styles.anchor}>
          {actions.slice(0, MAX_ACTIONS).map((action, index, shown) => (
            <DialAction
              key={action.key}
              action={action}
              index={index}
              count={shown.length}
              open={open}
              x={dialSpot(index, shown.length).k * step}
              y={dialSpot(index, shown.length).y}
              onPress={() => {
                setOpen(false);
                action.onPress();
              }}
            />
          ))}
          <TourTarget id="nav-add" style={styles.fab}>
            <TwPressable
              accessibilityRole="button"
              accessibilityLabel={open ? closeLabel : addLabel}
              accessibilityState={{ expanded: open }}
              onPress={() => setOpen((value) => !value)}
              className="size-14 items-center justify-center rounded-full bg-primary active:scale-90"
              style={styles.fabShadow}
            >
              <Animated.View style={plusStyle}>
                <Icon icon={Plus} size={28} color="--primary-foreground" />
              </Animated.View>
            </TwPressable>
          </TourTarget>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute' },
  shadow: { borderRadius: BAR_HEIGHT / 2 },
  highlight: { position: 'absolute', left: BAR_PAD, top: BAR_PAD },
  anchor: { position: 'absolute', top: 0, left: '50%', width: 0, height: 0 },
  fab: {
    position: 'absolute',
    top: HOLE_CY - TAB / 2,
    left: -TAB / 2,
  },
  fabShadow: { boxShadow: '0 2px 8px rgba(0,0,0,0.16)' },
});
