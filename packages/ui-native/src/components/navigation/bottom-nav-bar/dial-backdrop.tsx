import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

/** Blurs and darkens the screen behind the shortcuts; a tap closes them. */
export function DialBackdrop({
  open,
  progress,
  dark,
  closeLabel,
  onClose,
}: {
  open: boolean;
  /** 0 closed → 1 open. */
  progress: { readonly value: number };
  dark: boolean;
  closeLabel: string;
  onClose: () => void;
}) {
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, backdropStyle]}
    >
      <BlurView
        intensity={24}
        tint={dark ? 'dark' : 'default'}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: dark
              ? 'rgba(0, 0, 0, 0.7)'
              : 'rgba(10, 12, 20, 0.58)',
          },
        ]}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel={closeLabel}
        onPress={onClose}
      />
    </Animated.View>
  );
}
