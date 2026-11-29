import * as React from 'react';
import { PanResponder } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslations } from 'use-intl';

import type { AccountSummary } from '@finnit/core/accounts/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { BANK_CARD_HEIGHT } from '@finnit/ui-native/components/finance/bank-payment-card';

import { useScreenScrollLock } from '@/components/shell/screen';
import { AccountCardVisual } from './account-card-visual';

/** How much of each card behind the front one shows above it. */
const PEEK = 12;
/** Each card behind is this much smaller than the one before it. */
const SHRINK = 0.06;
/** Cards visible behind the front one. */
const BEHIND = 2;
/** A swipe this long (or a fast flick) changes the card. */
const SWIPE = 70;
/** How far the front card travels while it leaves. */
const TRAVEL = BANK_CARD_HEIGHT * 0.9;
const MOVE_MS = 260;
/** Room between the deck and the indicator under it (where cards disappear). */
const INDICATOR_GAP = 28;
/** How far past the cards' sides and top the clip reaches (their shadows). */
const CLIP_SIDE = 24;
/** Card shadows reach at most 20 below and 12 to the sides: inside the clip. */
const FRONT_SHADOW = '0 8px 12px rgba(0,0,0,0.16)';
const BEHIND_SHADOW = '0 -2px 8px rgba(0,0,0,0.10)';
const EASE = Easing.bezier(0.32, 0.72, 0, 1);

/**
 * Every account as a deck of cards: only the front one shows whole, with
 * the next two peeking above it. A swipe down sends the front card away
 * and brings the next one forward; a swipe up brings the previous one
 * back. The gesture stays in the deck (the screen doesn't scroll). A tap
 * opens the front account.
 */
export function AccountCardStack({
  accounts,
  holderName,
  onSelect,
}: {
  accounts: readonly AccountSummary[];
  holderName: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('accounts');
  const lockScroll = useScreenScrollLock();
  const count = accounts.length;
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

  if (count === 0) return null;
  const current = accounts[frontIndex] ?? accounts[0]!;
  const go = (step: 1 | -1) => {
    const target = (frontIndex + step + count) % count;
    front.set(target);
    setFrontIndex(target);
  };

  return (
    <TwView
      className="w-full items-center self-center"
      style={{ maxWidth: 360 }}
    >
      {/* The deck is clipped right above the indicator: a card leaving
          downwards (or coming back from below) passes behind it and
          everything under it. The clip reaches past the cards' sides and
          top so their shadows stay whole. */}
      <TwView
        style={{
          alignSelf: 'stretch',
          overflow: 'hidden',
          marginHorizontal: -CLIP_SIDE,
          paddingHorizontal: CLIP_SIDE,
          marginTop: -CLIP_SIDE,
          paddingTop: CLIP_SIDE,
          paddingBottom: INDICATOR_GAP,
        }}
      >
        <TwView
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('title')}
          accessibilityValue={{
            text: `${current.label}, ${current.balance} (${frontIndex + 1}/${count})`,
          }}
          accessibilityActions={[
            { name: 'increment' },
            { name: 'decrement' },
            { name: 'activate' },
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'increment') go(1);
            else if (event.nativeEvent.actionName === 'decrement') go(-1);
            else onSelect(current.id);
          }}
          // The finger on the deck holds the screen still.
          onTouchStart={() => lockScroll(true)}
          onTouchEnd={() => lockScroll(false)}
          onTouchCancel={() => lockScroll(false)}
          className="w-full"
          style={{ height: BANK_CARD_HEIGHT + PEEK * BEHIND }}
          {...pan.panHandlers}
        >
          {accounts.map((account, index) => {
            // Behind the front one, in order; React's order only decides which
            // card draws over which.
            const place = (index - frontIndex + count) % count;
            return (
              <DeckCard
                key={account.id}
                index={index}
                count={count}
                front={front}
                drag={drag}
                hidden={hidden}
                zIndex={
                  rising && count > 1 && place === count - 1
                    ? count + 1
                    : count - place
                }
              >
                <AccountCardVisual
                  account={account}
                  holderName={holderName}
                  onPress={place === 0 ? () => onSelect(account.id) : undefined}
                  showAmount
                  // Within the deck's clip, or its edges show as a box.
                  shadow={place === 0 ? FRONT_SHADOW : BEHIND_SHADOW}
                />
              </DeckCard>
            );
          })}
        </TwView>
      </TwView>
      {count > 1 ? (
        <TwView
          className="flex-row items-center gap-1.5"
          importantForAccessibility="no-hide-descendants"
        >
          {accounts.map((account, index) => (
            <TwView
              key={account.id}
              className={cn(
                'h-1.5 rounded-full',
                index === frontIndex
                  ? 'w-4 bg-on-surface-variant'
                  : 'w-1.5 bg-outline',
              )}
            />
          ))}
        </TwView>
      ) : null}
    </TwView>
  );
}

function DeckCard({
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
