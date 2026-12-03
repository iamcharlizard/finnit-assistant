import * as React from 'react';
import { PanResponder } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { EASE, MOVE_MS, SWIPE, TRAVEL } from './constants';

/**
 * The deck's state and swipe: `front` (the card in front), `drag` (positive:
 * the front card dragged down, going away; negative: the previous card coming
 * back up) and `hidden` live on the UI thread, so a change of card is one
 * frame; `frontIndex` and `rising` are React's copy for render order.
 */
export function useDeckPan(count: number) {
  // The deck's state lives on the UI thread, so a change of card is one
  // frame (no flash between the animation and React's render).
  const front = useSharedValue(0);
  // Positive: the front card dragged down (going away); negative: the
  // previous card coming back up.
  const drag = useSharedValue(0);
  // A card that just went to the back stays hidden until React has put it
  // behind the others (zIndex).
  const hidden = useSharedValue(-1);
  const [frontIndex, setFrontIndex] = React.useState(0);
  // While swiping up, the card at the back draws over the others (it rises
  // from below into the front).
  const [rising, setRising] = React.useState(false);

  // Fewer accounts (one archived or deleted): start over at the first.
  const [knownCount, setKnownCount] = React.useState(count);
  if (knownCount !== count) {
    setKnownCount(count);
    setFrontIndex(0);
  }
  React.useEffect(() => {
    front.set(0);
    drag.set(0);
  }, [count, front, drag]);

  React.useEffect(() => {
    hidden.set(-1);
  }, [frontIndex, hidden]);

  const settle = React.useCallback((target: number) => {
    setFrontIndex(target);
    setRising(false);
  }, []);

  const pan = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          count > 1 && Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          setRising(g.dy < 0);
          drag.set(Math.max(-TRAVEL, Math.min(TRAVEL, g.dy)));
        },
        onPanResponderRelease: (_, g) => {
          const next = g.dy > SWIPE || g.vy > 0.6;
          const previous = g.dy < -SWIPE || g.vy < -0.6;
          if (!next && !previous) {
            drag.set(
              withTiming(0, { duration: MOVE_MS, easing: EASE }, (done) => {
                if (done) scheduleOnRN(setRising, false);
              }),
            );
            return;
          }
          const step = next ? 1 : -1;
          drag.set(
            withTiming(
              step * TRAVEL,
              { duration: MOVE_MS, easing: EASE },
              (done) => {
                if (!done) return;
                const leaving = front.get();
                const target = (leaving + step + count) % count;
                if (next) hidden.set(leaving);
                front.set(target);
                drag.set(0);
                scheduleOnRN(settle, target);
              },
            ),
          );
        },
        onPanResponderTerminate: () => {
          drag.set(
            withTiming(0, { duration: MOVE_MS, easing: EASE }, (done) => {
              if (done) scheduleOnRN(setRising, false);
            }),
          );
        },
      }),
    [count, drag, front, hidden, settle],
  );

  const go = (step: 1 | -1) => {
    const target = (frontIndex + step + count) % count;
    front.set(target);
    setFrontIndex(target);
  };

  return { front, drag, hidden, frontIndex, rising, pan, go };
}
