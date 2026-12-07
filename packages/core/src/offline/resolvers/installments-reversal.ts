/**
 * Paso a meses on the device: what a card's credit can be the reversal of
 * (the API's InstallmentsReversalService.options), with the same matching
 * rule (`@finnit/rules/card-installments`).
 */
import { effectOf } from '@finnit/rules/balance-effect';
import {
  fitsReversal,
  REVERSAL_AMOUNT_TOLERANCE,
} from '@finnit/rules/card-installments';
import { addDays } from '@finnit/rules/credit-card-cycle';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError } from './debts';
import { num, presentation } from './finance';
import { LocalRuleError } from './recurring';

/** How far back an expense can be the purchase a credit reverses. */
const PURCHASE_LOOKBACK_DAYS = 60;
const dayOf = (value: unknown) => String(value).slice(0, 10);
const dateOf = (day: string) => `${day}T00:00:00.000Z`;

const effectOfRow = (row: Row) =>
  effectOf({
    type: row.type as 'income',
    amount: num(row.amount),
    balanceEffect: row.balanceEffect as number | null,
  });

/**
 * A credit on one of the user's credit cards that can be a purchase's
 * reversal (the API's InstallmentsReversalService.credit); throws why not.
 */
export async function reversalCredit(
  reader: Reader,
  ctx: LocalContext,
  transactionId: string,
): Promise<Row> {
  const credit = await reader.get('Transaction', transactionId);
  if (!credit || credit.userId !== ctx.userId)
    throw new LocalNotFoundError('Transaction not found');
  const account = await reader.get('Account', String(credit.accountId));
  if (account?.type !== 'credit')
    throw new LocalRuleError(
      'Only a credit on a credit card can be a purchase moving to installments',
    );
  if (effectOfRow(credit) <= 0)
    throw new LocalRuleError(
      'Only a credit (money back on the card) can be a reversal',
    );
  if (credit.isPending || credit.cancelledAt)
    throw new LocalRuleError(
      'A pending or cancelled movement cannot be a reversal',
    );
  if (account.bankDifferenceTransactionId === credit.id)
    throw new LocalRuleError(
      'The difference with the bank cannot be a reversal',
    );
  const transfers = [
    ...(await reader.list('Transfer', { fromTxnId: credit.id })),
    ...(await reader.list('Transfer', { toTxnId: credit.id })),
  ];
  if (transfers.length > 0)
    throw new LocalRuleError('A transfer cannot be a reversal');
  const loanRows = [
    ...(await reader.list('DebtPayment', { transactionId: credit.id })),
    ...(await reader.list('DebtCharge', { transactionId: credit.id })),
    ...(await reader.list('Debt', { disbursementTransactionId: credit.id })),
  ];
  if (loanRows.length > 0)
    throw new LocalRuleError('This movement belongs to a loan');
  return credit;
}

/** An expense free to be a plan's purchase: no plan, loan or scheduled payment has it. */
async function isFreeExpense(reader: Reader, row: Row): Promise<boolean> {
  if (row.type !== 'expense' || row.isPending || row.cancelledAt) return false;
  if ((await reader.list('Debt', { purchaseTransactionId: row.id })).length > 0)
    return false;
  if ((await reader.list('DebtPayment', { transactionId: row.id })).length > 0)
    return false;
  return (
    (await reader.list('RecurringOccurrence', { transactionId: row.id }))
      .length === 0
  );
}

async function displayName(reader: Reader, row: Row): Promise<string | null> {
  const alias = row.aliasId
    ? ((await reader.get('MerchantAlias', String(row.aliasId))) ?? undefined)
    : undefined;
  return presentation(row, alias).displayName || null;
}

export const installmentsReversalQueries: Record<string, RootResolver> = {
  async installmentsReversalOptions(args, ctx) {
    const reader = readerOf(ctx);
    const credit = await reversalCredit(
      reader,
      ctx,
      String(args.transactionId),
    );
    const amount = Math.abs(effectOfRow(credit));
    const day = dayOf(credit.txnDate);

    // The card's purchases in installments without a reversal yet.
    const debts = (
      await reader.list('Debt', {
        userId: ctx.userId,
        linkedAccountId: credit.accountId,
        loanType: 'card_installments',
      })
    ).filter(
      (d) =>
        d.startDate &&
        d.installmentsTotal !== null &&
        d.installmentsTotal !== undefined &&
        !d.reversalTransactionId,
    );
    const plans = [];
    for (const debt of debts) {
      const purchase = debt.purchaseTransactionId
        ? await reader.get('Transaction', String(debt.purchaseTransactionId))
        : null;
      const anchor = purchase
        ? { amount: num(purchase.amount), day: dayOf(purchase.txnDate) }
        : { amount: num(debt.principal), day: dayOf(debt.startDate) };
      if (anchor.day > day) continue;
      plans.push({
        key: `plan:${debt.id}`,
        debtId: debt.id,
        debtName: String(debt.name),
        purchaseTransactionId:
          (debt.purchaseTransactionId as string | null | undefined) ?? null,
        purchaseName: purchase ? await displayName(reader, purchase) : null,
        purchaseDate: dateOf(anchor.day),
        amount: anchor.amount,
        installmentsTotal: num(debt.installmentsTotal),
        fits: fitsReversal({ amount, day }, anchor),
      });
    }

    // Expenses on the card of the same amount, up to 60 days before.
    const since = addDays(day, -PURCHASE_LOOKBACK_DAYS);
    const expenses = [];
    for (const row of await reader.list('Transaction', {
      userId: ctx.userId,
      accountId: credit.accountId,
      type: 'expense',
    })) {
      const rowDay = dayOf(row.txnDate);
      if (rowDay < since || String(row.txnDate) > String(credit.txnDate))
        continue;
      if (Math.abs(num(row.amount) - amount) > REVERSAL_AMOUNT_TOLERANCE + 1e-9)
        continue;
      if (!(await isFreeExpense(reader, row))) continue;
      expenses.push({
        key: `purchase:${row.id}`,
        debtId: null,
        debtName: null,
        purchaseTransactionId: row.id,
        purchaseName: await displayName(reader, row),
        purchaseDate: String(row.txnDate),
        amount: num(row.amount),
        installmentsTotal: null,
        fits: fitsReversal(
          { amount, day },
          { amount: num(row.amount), day: rowDay },
        ),
      });
    }

    const candidates = [...plans, ...expenses].sort(
      (a, b) =>
        Number(b.fits) - Number(a.fits) ||
        Date.parse(b.purchaseDate) - Date.parse(a.purchaseDate),
    );
    const linkedDebt = (
      await reader.list('Debt', { reversalTransactionId: credit.id })
    )[0];
    const linked = linkedDebt
      ? { debtId: linkedDebt.id, debtName: String(linkedDebt.name) }
      : null;
    // Propose a plan when one alone fits, else an expense when one alone does.
    const plansFit = plans.filter((c) => c.fits);
    const expensesFit = expenses.filter((c) => c.fits);
    const suggested =
      plansFit.length === 1
        ? plansFit[0]
        : plansFit.length === 0 && expensesFit.length === 1
          ? expensesFit[0]
          : null;
    return {
      accountId: credit.accountId,
      amount,
      linked,
      suggestedKey: linked ? null : (suggested?.key ?? null),
      candidates,
    };
  },
};
