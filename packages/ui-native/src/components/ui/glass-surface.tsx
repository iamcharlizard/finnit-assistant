import type * as React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { useAppTheme, useElevation } from '../../theme/theme-root';

interface GlassSurfaceProps {
  /** Layout and shape; the corner radius also goes in `radius`. */
  className?: string;
  /**
   * The corner radius in points (a pill: half its height or more). The
   * system glass ignores a parent's clipping, so it gets the shape itself.
   */
  radius?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Floating chrome (bottom bar, header, FAB): the web's
 * `glass bg-glass border-glass-border shadow-elevation`. On iOS 26 it is
 * the system's Liquid Glass; elsewhere a blur under the theme's glass tint.
 * Use it only for what floats over scrolling content (cards don't blur).
 */
function GlassSurface({ className, radius = 0, style, children }: GlassSurfaceProps) {
  const { scheme } = useAppTheme();
  const elevation = useElevation();
  const liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const shape = { borderRadius: radius, borderCurve: 'continuous' as const };
  return (
    // The shadow lives on this outer box, which doesn't clip (clipping cut
    // the shadow off and left a square edge around the system glass).
    <TwView className={cn('border border-glass-border', className)} style={[shape, elevation, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, shape, styles.clip]}>
        {liquid ? (
          <GlassView style={[StyleSheet.absoluteFill, shape]} glassEffectStyle="regular" />
        ) : (
          <>
            <BlurView style={StyleSheet.absoluteFill} intensity={40} tint={scheme === 'dark' ? 'dark' : 'light'} />
            <TwView className="absolute inset-0 bg-glass" />
          </>
        )}
      </View>
      {children}
    </TwView>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });

export { GlassSurface, type GlassSurfaceProps };
