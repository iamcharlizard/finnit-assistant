import { TransactionType } from './enums';

/** A Prisma Decimal, a number or a numeric string: what `Number()` reads. */
export type NumberLike = number | string | { toString(): string };

const toCents = (value: number) => Math.round(value * 100) / 100;

/**
 * What a movement of this type does to its account's balance when nothing
 * else says so: income adds, everything else takes. Transfers, deposits and
 * adjustments pass their own sign instead.
 */
export function defaultEffect(type: TransactionType, amount: number): number {
  const value = toCents(Math.abs(amount));
  return type === TransactionType.income ? value : -value;
}

/** The movement's signed effect: the stored one, or by its type (older rows). */
export function effectOf(movement: {
  type: TransactionType;
  amount: NumberLike;
  balanceEffect?: NumberLike | null;
}): number {
  return movement.balanceEffect !== null && movement.balanceEffect !== undefined
    ? Number(movement.balanceEffect)
    : defaultEffect(movement.type, Number(movement.amount));
}

/**
 * Whether a movement stays out of its account's balance (and every total):
 * pending, or cancelled by the bank.
 */
export function notCounted(movement: {
  isPending?: boolean | null;
  cancelledAt?: Date | string | null;
}): boolean {
  return Boolean(movement.isPending || movement.cancelledAt);
}

/**
 * What a movement adds to its account's balance now: nothing while pending
 * or cancelled (pass `notCounted(movement)`).
 */
export function appliedEffect(
  effect: number,
  isPending: boolean | null | undefined,
): number {
  return isPending ? 0 : effect;
}

/** The same direction with a new amount (editing a movement's amount). */
export function withAmount(effect: number, amount: number): number {
  const value = toCents(Math.abs(amount));
  return effect < 0 ? -value : value;
}

/** Cents rounding the balance moves use. */
export function roundCents(value: number): number {
  return toCents(value);
}
