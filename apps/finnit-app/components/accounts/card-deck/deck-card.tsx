import type * as React from 'react';
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { BANK_CARD_HEIGHT } from '@finnit/ui-native/components/finance/bank-payment-card';

import { BEHIND, PEEK, SHRINK, TRAVEL } from './constants';

/** One card of the deck, placed and animated on the UI thread from the deck's front and drag. */
export function DeckCard({
  index,
  count,
  front,
  drag,
  hidden,
  zIndex,
  children,
}: {
  index: number;
  count: number;
  front: SharedValue<number>;
  drag: SharedValue<number>;
  hidden: SharedValue<number>;
  zIndex: number;
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const place = (index - front.get() + count) % count;
    const d = drag.get();
    const progress = Math.min(1, Math.abs(d) / TRAVEL);
    let depth = place;
    let translateY = 0;
    let opacity = 1;
    if (d >= 0) {
      // Going to the next card: the front one follows the finger down and
      // fades; the ones behind move one step forward.
      if (place === 0) {
        translateY = d;
        opacity = 1 - progress * 0.8;
      } else {
        depth = place - progress;
      }
    } else if (count > 1 && place === count - 1) {
      // Back to the previous card: it rises from below into the front.
      depth = 0;
      translateY = TRAVEL * (1 - progress);
      opacity = progress;
    } else {
      depth = place + progress;
    }
    const scale = 1 - SHRINK * Math.min(depth, BEHIND + 1);
    if (!(d < 0 && place === count - 1)) {
      // Lifted so the top edge peeks PEEK above the card in front of it
      // (scaling shrinks it toward its middle).
      translateY += -PEEK * depth - (BANK_CARD_HEIGHT * (1 - scale)) / 2;
      // A third card behind fades in as it moves up to second.
      if (depth > BEHIND)
        opacity = interpolate(depth, [BEHIND, BEHIND + 1], [1, 0], 'clamp');
    }
    if (hidden.get() === index) opacity = 0;
    return {
      opacity,
      transform: [{ translateY: translateY + PEEK * BEHIND }, { scale }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: 0, right: 0, top: 0, zIndex },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
