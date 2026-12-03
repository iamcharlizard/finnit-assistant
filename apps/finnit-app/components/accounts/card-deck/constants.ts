import { Easing } from 'react-native-reanimated';

import { BANK_CARD_HEIGHT } from '@finnit/ui-native/components/finance/bank-payment-card';

/** How much of each card behind the front one shows above it. */
export const PEEK = 12;
/** Each card behind is this much smaller than the one before it. */
export const SHRINK = 0.06;
/** Cards visible behind the front one. */
export const BEHIND = 2;
/** A swipe this long (or a fast flick) changes the card. */
export const SWIPE = 70;
/** How far the front card travels while it leaves. */
export const TRAVEL = BANK_CARD_HEIGHT * 0.9;
export const MOVE_MS = 260;
/** Room between the deck and the indicator under it (where cards disappear). */
export const INDICATOR_GAP = 28;
/** How far past the cards' sides and top the clip reaches (their shadows). */
export const CLIP_SIDE = 24;
/** Card shadows reach at most 20 below and 12 to the sides: inside the clip. */
export const FRONT_SHADOW = '0 8px 12px rgba(0,0,0,0.16)';
export const BEHIND_SHADOW = '0 -2px 8px rgba(0,0,0,0.10)';
export const EASE = Easing.bezier(0.32, 0.72, 0, 1);
