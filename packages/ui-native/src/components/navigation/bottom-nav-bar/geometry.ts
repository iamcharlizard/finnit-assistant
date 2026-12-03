import { Easing } from 'react-native-reanimated';

import {
  barSlots,
  notchArcs,
  notchRadius,
  svgNumber as n,
} from '@finnit/core/ui/bottom-nav-geometry';

/*
 * Geometry, the same as the web's AppBottomNav on phones: 56px round tabs,
 * a 72px slot under the "+", 8px gaps, 8px padding and a 1px border. The
 * "+" is as big as a tab, its center 2px below the bar's top, and the bar
 * has a round notch around it (6px gap, 8px fillets where it meets the
 * top edge).
 */
export const TAB = 56;
export const SLOT = 72;
export const GAP = 8;

const BAR = barSlots(TAB, SLOT, GAP);
export const SLOT_LEFT = BAR.left;
export const BAR_WIDTH = BAR.width;
export const BAR_HEIGHT = BAR.height;

export const EASE = Easing.bezier(0.32, 0.72, 0, 1);

/**
 * The bar's outline: a pill with the notch bitten out of its top edge,
 * inset by `o` (half the stroke) so the 1px border is not clipped. The
 * offset is in the coordinates (no x/y props on the Path, which Android
 * renderers have placed differently).
 */
function barPath(width: number, height: number, o = 0.5): string {
  const w = width - 2 * o;
  const h = height - 2 * o;
  const r = h / 2;
  const cx = o + w / 2;
  const top = o;
  const { dx, arcs } = notchArcs(cx, top, notchRadius(TAB));
  return [
    `M${n(o + r)} ${n(top)}`,
    `H${n(cx - dx)}`,
    ...arcs,
    `H${n(o + w - r)}`,
    `A${r} ${r} 0 0 1 ${n(o + w - r)} ${n(o + h)}`,
    `H${n(o + r)}`,
    `A${r} ${r} 0 0 1 ${n(o + r)} ${n(top)}`,
    'Z',
  ].join(' ');
}

export const BAR_PATH = barPath(BAR_WIDTH, BAR_HEIGHT);
/** Room kept on each side of the bar when the screen is narrow. */
export const SIDE_ROOM = 8;

/*
 * The "+" menu: up to six shortcuts in rows of three above the button,
 * the first row (the everyday ones) nearest to it. Each row is centered,
 * so a last row with fewer shortcuts stays in the middle. `ROW_Y` is the
 * height of each row's center above the button's center.
 */
const PER_ROW = 3;
const ROW_Y = [-104, -212];
export const MAX_ACTIONS = PER_ROW * ROW_Y.length;
export const DIAL = 60;

/** Where shortcut `index` of `count` sits, in column steps and px above the "+". */
export function dialSpot(
  index: number,
  count: number,
): { k: number; y: number } {
  const row = Math.floor(index / PER_ROW);
  const inRow = Math.min(PER_ROW, count - row * PER_ROW);
  return { k: (index % PER_ROW) - (inRow - 1) / 2, y: ROW_Y[row]! };
}
