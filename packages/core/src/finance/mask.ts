/**
 * Amounts hidden on screen ("ocultar montos"): every figure shows the same
 * placeholder, so nothing about its size leaks.
 */
export const MASKED_AMOUNT = '$ ••••';

export function maskIf(hidden: boolean, text: string): string {
  return hidden ? MASKED_AMOUNT : text;
}

/**
 * Amounts as formatMoney / compactAmount write them, with their sign:
 * "$1,234.56", "-US$80.00", "€12", "$12k", "+$1.3M", and "CAD 12.00" for
 * currencies without a symbol (cents required there, so "MSI 12" stays).
 */
const MONEY_IN_TEXT =
  /[+-]?(?:(?:US\$|\$|€)\d[\d,]*(?:\.\d+)?(?:[kM](?![A-Za-z]))?|\b[A-Z]{3} \d[\d,]*\.\d{2}\b)/g;

/**
 * Every amount inside a label replaced by MASKED_AMOUNT ("15 nov ·
 * $1,234.56" → "15 nov · $ ••••"); dates, counts and percentages stay.
 */
export function maskMoneyText(text: string): string {
  return text.replace(MONEY_IN_TEXT, MASKED_AMOUNT);
}

/** maskMoneyText that keeps null / undefined. */
export function maskMoneyLabel<T extends string | null | undefined>(
  text: T,
): T {
  return (typeof text === 'string' ? maskMoneyText(text) : text) as T;
}

/**
 * A view row with the amounts of its own text fields masked (shallow:
 * nested objects, such as the API row it was built from, are left as they
 * are, so forms opened from it keep the real values). Numbers stay: charts
 * that would draw them are left out by the screen.
 */
export function maskRowLabels<T extends object>(row: T): T {
  const out = { ...row } as Record<string, unknown>;
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === 'string') out[key] = maskMoneyText(value);
  }
  return out as T;
}
