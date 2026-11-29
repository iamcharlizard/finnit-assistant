/** Merchant texts as stable keys: the bank sync, suggestions and loan matching share them. */

// "(007:012)", "007 DE 012", "3/12" in parentheses, "MSI", "A MESES", "MESES SIN INTERESES".
const INSTALLMENT_MARKERS = [
  /\(\s*\d{1,3}\s*[:/]\s*\d{1,3}\s*\)/,
  /\b\d{1,3}\s+DE\s+\d{1,3}\b/,
  /\bMSI\b/,
  /\bA\s*MESES/,
  /MESES\s+SIN\s+INTERESES/,
];

/**
 * Mexican RFC (tax id) printed after the merchant: 3–4 letters, 6 digits
 * (date) and a 3-character homoclave, often followed by "MX". Banks sometimes
 * glue it to the previous word ("ONLYFANSFPA 231020BF8MX"), so 3 letters
 * without a leading space are taken too.
 */
const RFC = /(?:\s[A-Z&]{3,4}|[A-Z&]{3})\s?\d{6}[A-Z0-9]{3}(?:MX)?(?=\s|$)/g;

export function upperAscii(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
}

/** Installment purchases ("meses sin intereses") are handled by statements. */
export function isInstallmentText(value: string): boolean {
  const text = upperAscii(value);
  return INSTALLMENT_MARKERS.some((marker) => marker.test(text));
}

/**
 * Merchant as a stable, readable string: uppercase, no accents, no RFC,
 * reference numbers, installment markers or punctuation.
 * "KSK*VID ONLYFANS FPA 231020BF8MX" → "KSK VID ONLYFANS".
 */
export function normalizeMerchant(value: string): string {
  return upperAscii(value)
    .replace(INSTALLMENT_MARKERS[0]!, ' ')
    .replace(RFC, ' ')
    .replace(/[^A-Z0-9& ]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !/\d/.test(word) && word !== '&')
    .join(' ');
}

/** Grouping key: banks drop spaces at random ("APPLE.COM/BILLCUPERTINOCA"). */
export function merchantKey(merchant: string): string {
  return merchant.replace(/\s+/g, '');
}

