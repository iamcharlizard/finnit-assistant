/** Preset looks of an account card (web `BankPaymentCard`, mobile too). */
export type CardVariant =
  | 'platinum'
  | 'virtual'
  | 'premium'
  | 'stealth'
  /** The theme's own surface: the default cash account ("Efectivo") always. */
  | 'neutral';
