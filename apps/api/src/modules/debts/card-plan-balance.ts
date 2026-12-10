import {
  AccountType,
  LoanType,
  Prisma,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import { CardPlanBalanceError } from '../../common/exceptions/graphql-error.exception';
import { moveBalance } from '../../common/utils/balance-effect.util';

type Client = Prisma.TransactionClient | PrismaService;

/** Description of the adjustment that adds a plan's remaining to its card. */
export const CARD_PLAN_BALANCE_DESCRIPTION = 'MSI pending balance';

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Whether a card purchase in installments may be put in its card's balance
 * (`cardBalance` / setCardPlanBalance): a card plan without a purchase
 * charge, a reversal or a balance date already, on a credit card no bank
 * connection updates (a synced card gets the bank's own charges). Throws
 * `cardPlanBalanceNotAllowed` otherwise.
 */
export async function assertCardPlanBalance(
  client: Client,
  userId: string,
  plan: {
    loanType?: LoanType | null;
    linkedAccountId?: string | null;
    purchaseTransactionId?: string | null;
    reversalTransactionId?: string | null;
    cardBalanceFrom?: Date | null;
  },
): Promise<void> {
  if (plan.loanType !== LoanType.card_installments) {
    throw new CardPlanBalanceError(
      'Only card purchases in installments go in the card balance',
    );
  }
  if (plan.purchaseTransactionId || plan.reversalTransactionId) {
    throw new CardPlanBalanceError(
      'This purchase has its charge or reversal on the card already',
    );
  }
  if (plan.cardBalanceFrom) {
    throw new CardPlanBalanceError(
      "This purchase is already in the card's balance",
    );
  }
  const card = plan.linkedAccountId
    ? await client.account.findFirst({
        where: { id: plan.linkedAccountId, userId },
        select: { type: true, _count: { select: { linkedAccounts: true } } },
      })
    : null;
  if (!card || card.type !== AccountType.credit) {
    throw new CardPlanBalanceError('The purchase needs a credit card');
  }
  if (card._count.linkedAccounts > 0) {
    throw new CardPlanBalanceError(
      'A card connected to a bank gets its charges from the bank',
    );
  }
}

/**
 * Adds what is left of a plan to its card's balance: an adjustment dated
 * `date` with −`amount` as its effect (an adjustment never counts as
 * spending). Nothing when nothing is left.
 */
export async function addPlanToCardBalance(
  tx: Prisma.TransactionClient,
  input: { userId: string; accountId: string; amount: number; date: Date },
): Promise<string | null> {
  const amount = cents(input.amount);
  if (!(amount > 0)) return null;
  const account = await tx.account.findFirst({
    where: { id: input.accountId, userId: input.userId },
    select: { id: true, currency: true },
  });
  if (!account) return null;
  const movement = await tx.transaction.create({
    data: {
      userId: input.userId,
      accountId: account.id,
      type: TransactionType.adjustment,
      amount,
      balanceEffect: -amount,
      currency: account.currency,
      txnDate: input.date,
      description: CARD_PLAN_BALANCE_DESCRIPTION,
      source: TransactionSource.manual,
    },
  });
  await moveBalance(tx, account.id, -amount);
  return movement.id;
}
