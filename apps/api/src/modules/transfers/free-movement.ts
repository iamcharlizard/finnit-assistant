import { Prisma } from '@finnit/database';

/**
 * Movements that already belong to something that keeps them as they are:
 * a transfer, a loan, the account's "Diferencia con el banco", or the bank's
 * reversal of a purchase moved to installments (linked to its plan).
 */
export const FREE_MOVEMENT: Prisma.TransactionWhereInput = {
  transferFrom: { is: null },
  transferTo: { is: null },
  bankDifferenceOf: { is: null },
  debtPayments: { none: {} },
  debtCharge: { is: null },
  debtDisbursement: { is: null },
  debtReversal: { is: null },
};
