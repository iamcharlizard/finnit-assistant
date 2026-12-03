import type * as React from 'react';

import {
  barSlots,
  notchArcs,
  notchRadius,
  svgNumber as n,
} from '@finnit/core/ui/bottom-nav-geometry';

export const EASE = 'ease-[cubic-bezier(0.32,0.72,0,1)]';

/*
 * Bar geometry, phones and tablets (md): tab circles, the slot under the
 * "+" and the gaps; 8px padding and a 1px border around them. Must match
 * the classes on the bar (`gap-2 md:gap-4`, tab and slot sizes).
 *
 * The "+" is as big as the tabs and its center sits 2px below the bar's top
 * (so it sticks out). The cut-out around it: a hole 6px wider than the "+",
 * centered there, with 8px fillets where it meets the
 * top edge so those corners are round (`@finnit/core/ui/bottom-nav-geometry`,
 * shared with the app's BottomNavBar). Drawn as an SVG mask, 40px larger
 * than the bar on every side so its shadow isn't cut off.
 */
const MASK_PAD = 40;

function barGeometry(tab: number, slot: number, gap: number) {
  const { left, width, height } = barSlots(tab, slot, gap);
  return { left, width, height, mask: notchMask(width, height, tab) };
}

function notchMask(barW: number, barH: number, tab: number): string {
  const cx = barW / 2 + MASK_PAD;
  const top = MASK_PAD;
  const { dx, arcs } = notchArcs(cx, top, notchRadius(tab));
  const w = barW + 2 * MASK_PAD;
  const h = barH + 2 * MASK_PAD;
  const bite = [`M${n(cx - dx)} ${top}`, ...arcs, `V0H${n(cx - dx)}Z`].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path fill-rule="evenodd" d="M0 0H${w}V${h}H0Z${bite}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Phones: 56px tabs, 72px slot, 8px gaps (346 × 74: fits a 360px phone). */
export const PHONE = barGeometry(56, 72, 8);
/** Tablets in portrait: 76px tabs with their names, 84px slot, 16px gaps (470 × 94). */
export const TABLET = barGeometry(76, 84, 16);

/** The mask for each size, picked by CSS (`md:`), so the server renders it. */
export const BAR_STYLE = {
  '--notch-phone': PHONE.mask,
  '--notch-tablet': TABLET.mask,
  '--notch-size-phone': `${PHONE.width + 2 * MASK_PAD}px ${PHONE.height + 2 * MASK_PAD}px`,
  '--notch-size-tablet': `${TABLET.width + 2 * MASK_PAD}px ${TABLET.height + 2 * MASK_PAD}px`,
  maskPosition: `-${MASK_PAD}px -${MASK_PAD}px`,
  maskRepeat: 'no-repeat',
  maskClip: 'no-clip',
} as React.CSSProperties;
export const BAR_MASK =
  '[mask-image:var(--notch-phone)] [mask-size:var(--notch-size-phone)] md:[mask-image:var(--notch-tablet)] md:[mask-size:var(--notch-size-tablet)]';
