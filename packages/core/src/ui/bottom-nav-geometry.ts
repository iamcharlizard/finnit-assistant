/**
 * Geometry of the floating bottom bar with the notched "+", shared by the
 * web's AppBottomNav (`apps/web/components/navigation/bottom-nav/`) and
 * `@finnit/ui-native`'s BottomNavBar.
 *
 * The bar holds five slots (tab, tab, the slot under the "+", tab, tab)
 * with 8px padding and a 1px border around them. The "+" is as big as a
 * tab and its center sits `HOLE_CY` below the bar's top (so it sticks out).
 * The notch around it is a hole `NOTCH_GAP` wider than the "+", with
 * `FILLET` fillets where it meets the top edge so those corners are round.
 */

/** Space between the "+" and the bar. */
export const NOTCH_GAP = 6;
/** How far below the bar's top the "+" (and the hole) is centered. */
export const HOLE_CY = 2;
/** Radius of the rounded corners where the notch meets the top edge. */
export const FILLET = 8;
/** Padding inside the bar, around the slots. */
export const BAR_PAD = 8;

export interface BarSlots {
  /** Where each of the five slots starts (for the sliding highlight). */
  left: number[];
  /** The bar's outer size, padding and 1px border included. */
  width: number;
  height: number;
}

/** The slots of a bar with `tab`-wide tabs, a `slot`-wide "+" slot and `gap` between them. */
export function barSlots(tab: number, slot: number, gap: number): BarSlots {
  const widths = [tab, tab, slot, tab, tab];
  const left = widths.map(
    (_, i) => widths.slice(0, i).reduce((sum, w) => sum + w, 0) + i * gap,
  );
  const width =
    widths.reduce((sum, w) => sum + w, 0) + 4 * gap + 2 * BAR_PAD + 2;
  const height = tab + 2 * BAR_PAD + 2;
  return { left, width, height };
}

/** Radius of the hole around a `tab`-sized "+". */
export function notchRadius(tab: number): number {
  return tab / 2 + NOTCH_GAP;
}

/**
 * The notch bitten out of a top edge at height `top`, centered on `cx`:
 * it starts on the edge at `cx - dx`, and `arcs` are the three SVG arc
 * commands (fillet, hole, fillet) that end on the edge at `cx + dx`.
 */
export function notchArcs(
  cx: number,
  top: number,
  holeR: number,
): { dx: number; arcs: string[] } {
  // Fillet centers sit FILLET below the edge, FILLET outside the hole.
  const reach = holeR + FILLET;
  const dx = Math.sqrt(reach ** 2 - (FILLET - HOLE_CY) ** 2);
  // Where each fillet touches the hole.
  const hx = (dx * holeR) / reach;
  const hy = top + HOLE_CY + ((FILLET - HOLE_CY) * holeR) / reach;
  return {
    dx,
    arcs: [
      `A${FILLET} ${FILLET} 0 0 1 ${svgNumber(cx - hx)} ${svgNumber(hy)}`,
      `A${holeR} ${holeR} 0 0 0 ${svgNumber(cx + hx)} ${svgNumber(hy)}`,
      `A${FILLET} ${FILLET} 0 0 1 ${svgNumber(cx + dx)} ${svgNumber(top)}`,
    ],
  };
}

/** A coordinate for an SVG path, with three decimals. */
export function svgNumber(value: number): string {
  return value.toFixed(3);
}
