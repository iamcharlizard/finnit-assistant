/**
 * Paying cash (maybe with a discount) against months without interest
 * ("MSI"): totals, the installment, what the discount saves and what the
 * money would earn kept saved meanwhile.
 */
import { cents, round1 } from './advisor-math';
import { INTEREST_VAT_RATE } from './loan-math';

export type MsiNote =
  /** The cash discount saves more than keeping the money would earn. */
  | 'cash_discount_wins'
  /** Keeping the money (and its yield) beats the discount. */
  | 'msi_wins'
  /** Same cost either way. */
  | 'same_cost'
  | 'no_cash_discount'
  /** The installment is over 10% of the monthly income. */
  | 'installment_heavy'
  /** Not paying the card's statement in full would cost the card's rate. */
  | 'card_rate_risk';

export interface MsiVsCash {
  cashTotal: number;
  msiTotal: number;
  monthlyInstallment: number;
  /** What paying cash saves (the discount). */
  cashSaving: number;
  /** What the price would earn kept saved while paying installments. */
  yieldEarned: number;
  /** MSI total minus the yield earned. */
  msiNetCost: number;
  /** Installment as % of monthly income; null without income. */
  installmentSharePct: number | null;
  /** One month of the card's interest (VAT included) on the full price, if it isn't paid in full. */
  revolvingInterestMonth: number | null;
  recommendation: 'cash' | 'msi' | 'either';
  notes: MsiNote[];
}

export const MSI_HEAVY_SHARE_PCT = 10;

export function compareMsiVsCash(input: {
  price: number;
  months: number;
  /** Discount for paying cash, % of the price. */
  cashDiscountPct?: number;
  /** The card's yearly interest rate, %. */
  annualRate?: number;
  /** Yearly yield the money would earn kept saved, %. */
  savingsYieldPct?: number;
  monthlyIncome?: number;
}): MsiVsCash {
  const price = Math.max(0, input.price);
  const months = Math.max(1, Math.floor(input.months));
  const discount = Math.min(100, Math.max(0, input.cashDiscountPct ?? 0));
  const cashTotal = cents(price * (1 - discount / 100));
  const installment = price / months;

  // Kept saved, the money still owed earns the yield month by month.
  const monthlyYield = Math.max(0, input.savingsYieldPct ?? 0) / 100 / 12;
  let yieldEarned = 0;
  for (let m = 0; m < months; m++) {
    yieldEarned += (price - installment * m) * monthlyYield;
  }
  yieldEarned = cents(yieldEarned);

  const cashSaving = cents(price - cashTotal);
  const msiNetCost = cents(price - yieldEarned);
  const income = input.monthlyIncome ?? 0;
  const installmentSharePct =
    income > 0 ? round1((installment / income) * 100) : null;
  const revolvingInterestMonth =
    input.annualRate && input.annualRate > 0
      ? cents(price * (input.annualRate / 100 / 12) * (1 + INTEREST_VAT_RATE))
      : null;

  const notes: MsiNote[] = [];
  let recommendation: MsiVsCash['recommendation'];
  if (cashTotal < msiNetCost) {
    recommendation = 'cash';
    notes.push('cash_discount_wins');
  } else if (msiNetCost < cashTotal) {
    recommendation = 'msi';
    notes.push('msi_wins');
  } else {
    recommendation = 'either';
    notes.push('same_cost');
  }
  if (discount === 0) notes.push('no_cash_discount');
  if (
    installmentSharePct !== null &&
    installmentSharePct > MSI_HEAVY_SHARE_PCT
  ) {
    notes.push('installment_heavy');
  }
  if (revolvingInterestMonth !== null) notes.push('card_rate_risk');

  return {
    cashTotal,
    msiTotal: cents(price),
    monthlyInstallment: cents(installment),
    cashSaving,
    yieldEarned,
    msiNetCost,
    installmentSharePct,
    revolvingInterestMonth,
    recommendation,
    notes,
  };
}
