import * as React from 'react';
import type { DimensionValue } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';

const PULSE_MS = 900;

interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  /** Corners (default: a pill for thin bars). */
  radius?: number;
  className?: string;
}

/**
 * A placeholder block while something loads (@finnit/ui's Skeleton): a
 * rounded grey bar with a soft pulse (still with "Reduce motion"). Shape
 * the loading state like what will show, so nothing jumps when it arrives.
 */
function Skeleton({ width = '100%', height = 14, radius, className }: SkeletonProps) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  React.useEffect(() => {
    if (reduceMotion) return;
    opacity.set(withRepeat(withTiming(0.45, { duration: PULSE_MS, easing: Easing.inOut(Easing.ease) }), -1, true));
  }, [opacity, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius ?? height / 2 }, style]}
    >
      <TwView className={cn('flex-1 bg-on-background-10', className)} style={{ borderRadius: radius ?? height / 2 }} />
    </Animated.View>
  );
}

export { Skeleton, type SkeletonProps };
