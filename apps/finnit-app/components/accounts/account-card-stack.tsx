import { useTranslations } from 'use-intl';

import type { AccountSummary } from '@finnit/core/accounts/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { BANK_CARD_HEIGHT } from '@finnit/ui-native/components/finance/bank-payment-card';

import { useScreenScrollLock } from '@/components/shell/screen';
import { AccountCardVisual } from './account-card-visual';
import {
  BEHIND,
  BEHIND_SHADOW,
  CLIP_SIDE,
  FRONT_SHADOW,
  INDICATOR_GAP,
  PEEK,
} from './card-deck/constants';
import { DeckCard } from './card-deck/deck-card';
import { useDeckPan } from './card-deck/use-deck-pan';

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
  const { front, drag, hidden, frontIndex, rising, pan, go } =
    useDeckPan(count);

  if (count === 0) return null;
  const current = accounts[frontIndex] ?? accounts[0]!;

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
