import {
  isHexColor,
  LIGHT_TEXT,
  normalizeHex,
  readableTextColor,
} from '../format/color';

/** Preset looks of an account card (web `BankPaymentCard`, mobile too). */
export type CardVariant =
  | 'platinum'
  | 'virtual'
  | 'premium'
  | 'stealth'
  /** The theme's own surface: the default cash account ("Efectivo") always. */
  | 'neutral';

export interface CustomCardColors {
  /** Normalized '#RRGGBB'. */
  primary: string;
  /** Second stop of a 135° gradient, when given and valid. */
  secondary?: string;
  /** White or near-black, whichever keeps WCAG AA on both stops. */
  textColor: string;
  /** `textColor` is the light one. */
  lightText: boolean;
}

/**
 * A card's custom colors, or `undefined` when `primaryColor` is missing or
 * not a hex color (the card then uses its preset `variant`).
 */
export function customCardColors(
  primaryColor?: string,
  secondaryColor?: string,
): CustomCardColors | undefined {
  if (!primaryColor || !isHexColor(primaryColor)) return undefined;
  const primary = normalizeHex(primaryColor);
  const secondary =
    secondaryColor && isHexColor(secondaryColor)
      ? normalizeHex(secondaryColor)
      : undefined;
  const textColor = readableTextColor(
    secondary ? [primary, secondary] : primary,
  );
  return { primary, secondary, textColor, lightText: textColor === LIGHT_TEXT };
}
