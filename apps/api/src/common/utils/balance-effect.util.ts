import { Prisma } from '@finnit/database';
import { roundCents } from '@finnit/rules/balance-effect';

// The pure rules live in @finnit/rules (the apps apply them offline).
export {
  appliedEffect,
  defaultEffect,
  effectOf,
  notCounted,
  withAmount,
} from '@finnit/rules/balance-effect';

type Client = Prisma.TransactionClient;

/** Moves an account's balance by `change` (no write when it is 0). */
export async function moveBalance(
  tx: Client,
  accountId: string,
  change: number,
): Promise<void> {
  const value = roundCents(change);
  if (value === 0) return;
  await tx.account.update({
    where: { id: accountId },
    data: { balanceCurrent: { increment: value } },
  });
}
