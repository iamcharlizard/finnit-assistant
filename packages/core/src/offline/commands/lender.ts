/**
 * One payment to a person on the device, as the API records it
 * (`recordLenderPayment`): one expense movement, one debt payment per loan
 * it reaches, split with the same rules (`allocateToItems`). Installments
 * and scheduled payments show what was put on them at once; the server
 * works the rest out again when the change syncs.
 */
import {
  allocateToItems,
  sortPayable,
  type ItemsAllocation,
  type LenderLoanItems,
} from '@finnit/rules/lender-payment';
import { toDateOnly } from '@finnit/rules/schedule';

import { opLabel } from '../labels';
import { Draft } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError, type DebtLedger } from '../resolvers/debts';
import { num } from '../resolvers/finance';
import { lenderItems, lenderLoans } from '../resolvers/lender';
import { LocalRuleError, occurrenceById } from '../resolvers/recurring';
import {
  applyPayment,
  catalogCategoryId,
  clockOf,
  LOAN_PAYMENTS_CATEGORY_KEY,
  needs,
  syncDebtStatus,
} from './recurring';

type Input = Record<string, unknown>;

const CENT = 0.01;
const cents = (n: number) => Math.round(n * 100) / 100;
const dayIso = (value: unknown) =>
  toDateOnly(new Date(String(value))).toISOString();

/** Splits the payment as the API does; refuses what it would refuse. */
export function splitLenderPayment(
  loans: LenderLoanItems[],
  input: { amount: number; itemIds?: string[]; receiverId?: string | null },
  options: { fill?: boolean; preferDates?: string[] } = {},
): ItemsAllocation {
  const items = loans.flatMap((loan) => loan.items);
  const extras = loans.map((loan) => ({
    debtId: loan.debtId,
    amount: loan.extra,
  }));
  const picked = [...new Set(input.itemIds ?? [])].filter(Boolean);
  let result: ItemsAllocation;
  if (options.fill) {
    // recordDebtPayment of a personal loan: the chosen ones first, then oldest first.
    const prefer = new Set(options.preferDates ?? []);
    const first = items.filter(
      (item) =>
        picked.includes(item.id) ||
        (item.dueDate !== null && prefer.has(item.dueDate)),
    );
    const ordered = [
      ...sortPayable(first),
      ...sortPayable(items.filter((item) => !first.includes(item))),
    ];
    result = allocateToItems({
      amount: input.amount,
      items: ordered.map((item) => ({ ...item, dueDate: null })),
      picked: [],
      extras,
    });
  } else {
    result = allocateToItems({
      amount: input.amount,
      items,
      picked,
      receiverId: picked.length > 0 ? input.receiverId : null,
      extras,
    });
  }
  if (result.error === 'overBalance') {
    throw new LocalRuleError(
      `Payment amount exceeds what is owed by ${result.leftover}`,
      'DEBT_OVERPAYMENT',
    );
  }
  if (result.error)
    throw new LocalRuleError(
      `Lender payment: ${result.error} (${result.leftover})`,
      'LENDER_PAYMENT_SPLIT',
    );
  return result;
}

/**
 * Writes the movement, the debt payments and what each item gets. Returns
 * the movement's id and each loan's payment id.
 */
export async function writeLenderPayment(
  ctx: LocalContext,
  draft: Draft,
  ledgers: DebtLedger[],
  loans: LenderLoanItems[],
  split: ItemsAllocation,
  input: Input,
  ids: { transactionId?: string; paymentIds?: Record<string, string> } = {},
): Promise<{ transactionId: string; paymentIds: Record<string, string> }> {
  const amount = num(input.amount);
  const account = await draft.get('Account', String(input.accountId));
  if (!account || account.userId !== ctx.userId)
    throw new LocalNotFoundError('Account not found');
  const touched = ledgers.filter((l) =>
    split.byDebt.some((part) => part.debtId === l.row.id),
  );
  const first = ledgers[0]?.row;
  const contact = first?.lenderContactId
    ? await draft.get('Contact', String(first.lenderContactId))
    : null;
  const lender = String(
    contact?.name ?? first?.lenderName ?? first?.name ?? '',
  );
  const categoryId =
    (input.categoryId as string | undefined) ??
    (touched.find((l) => l.expense?.categoryId)?.expense?.categoryId as
      | string
      | undefined) ??
    (await catalogCategoryId(ctx, LOAN_PAYMENTS_CATEGORY_KEY)) ??
    null;
  const date = dayIso(input.date);
  const now = ctx.now.toISOString();
  const transactionId = ids.transactionId ?? ctx.uuid();
  draft.put('Transaction', transactionId, {
    id: transactionId,
    userId: ctx.userId,
    accountId: account.id,
    categoryId,
    categorySource: categoryId ? 'manual' : null,
    type: 'expense',
    amount,
    balanceEffect: -amount,
    currency: account.currency,
    txnDate: date,
    description: touched.length === 1 ? touched[0]!.row.name : lender,
    merchantName: lender,
    notes: null,
    isPending: false,
    inProcess: false,
    cancelledAt: null,
    isRecurringInstance: false,
    source: 'manual',
    aliasId: null,
    aliasName: null,
    isPrivate: false,
    suggestedCategoryId: null,
    createdAt: now,
    updatedAt: now,
    version: 1,
  });
  draft.patch('Account', account.id, undefined, { balanceCurrent: -amount });

  const kinds = new Map(
    loans.flatMap((loan) => loan.items).map((item) => [item.id, item]),
  );
  const paymentIds: Record<string, string> = {};
  for (const part of split.byDebt) {
    const paymentId = ids.paymentIds?.[part.debtId] ?? ctx.uuid();
    paymentIds[part.debtId] = paymentId;
    draft.put('DebtPayment', paymentId, {
      id: paymentId,
      debtId: part.debtId,
      transactionId,
      isHistorical: false,
      amount: part.amount,
      date,
      chargeId: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    const ledger = ledgers.find((l) => l.row.id === part.debtId)!;
    // What each scheduled payment's installments got (by date).
    const byDate = new Map<string, number>();
    for (const a of split.allocations.filter((x) => x.debtId === part.debtId)) {
      const item = kinds.get(a.id)!;
      const id = ctx.uuid();
      const target =
        item.kind === 'installment'
          ? { installmentId: a.id, occurrenceId: null }
          : { occurrenceId: a.id, installmentId: null };
      draft.put('DebtPaymentAllocation', id, {
        id,
        paymentId,
        ...target,
        amount: a.amount,
        createdAt: now,
        updatedAt: now,
        version: 1,
      });
      if (item.kind === 'installment') {
        draft.patch(
          'DebtChargeInstallment',
          a.id,
          { updatedAt: now },
          { paidAmount: a.amount },
        );
        if (item.dueDate)
          byDate.set(
            item.dueDate,
            cents((byDate.get(item.dueDate) ?? 0) + a.amount),
          );
      } else {
        draft.patch(
          'RecurringOccurrence',
          a.id,
          { updatedAt: now },
          { paidAmount: a.amount },
        );
        if (a.settles) await settle(ctx, draft, a.id);
      }
    }
    if (ledger.expense && byDate.size > 0) {
      const occurrences = await draft.list('RecurringOccurrence', {
        recurringExpenseId: ledger.expense.id,
      });
      for (const [day, given] of byDate) {
        const o = occurrences.find(
          (x) => String(x.originalDueDate ?? x.dueDate).slice(0, 10) === day,
        );
        if (!o || (o.status !== 'upcoming' && o.status !== 'missed')) continue;
        draft.patch(
          'RecurringOccurrence',
          o.id,
          { updatedAt: now },
          { paidAmount: given },
        );
        if (num(o.paidAmount) + given + CENT / 2 >= num(o.expectedAmount))
          await settle(ctx, draft, o.id);
      }
    }
    await syncDebtStatus(draft, part.debtId);
  }
  return { transactionId, paymentIds };
}

/** A scheduled payment covered in full is paid (the API's markPaidInTransaction). */
async function settle(ctx: LocalContext, draft: Draft, occurrenceId: string) {
  const { occurrence, expense, virtual } = await occurrenceById(
    draft,
    ctx,
    occurrenceId,
  );
  if (occurrence.status === 'paid') return;
  await applyPayment(ctx, draft, occurrence, expense, virtual, null);
}

export const lenderCommands: Record<string, RootResolver> = {
  async recordLenderPayment(args, ctx) {
    const input = args.input as Input;
    const amount = num(input.amount);
    if (!(amount > 0))
      throw new LocalRuleError('The payment must be greater than 0');
    const draft = new Draft(ctx);
    const ledgers = await lenderLoans(draft, ctx, input);
    const loans = await lenderItems(draft, ctx, ledgers);
    const owed = cents(loans.reduce((sum, loan) => sum + loan.balance, 0));
    if (amount > owed + CENT) {
      throw new LocalRuleError(
        `Payment amount (${amount}) exceeds what is owed (${owed})`,
        'DEBT_OVERPAYMENT',
      );
    }
    const split = splitLenderPayment(loans, {
      amount,
      itemIds: (input.itemIds as string[] | undefined) ?? [],
      receiverId: (input.receiverId as string | undefined) ?? null,
    });
    const { transactionId, paymentIds } = await writeLenderPayment(
      ctx,
      draft,
      ledgers,
      loans,
      split,
      input,
    );
    const contactId = input.contactId ? String(input.contactId) : null;
    const name = String(
      (contactId ? (await draft.get('Contact', contactId))?.name : null) ??
        ledgers[0]?.row.lenderName ??
        ledgers[0]?.row.name ??
        '',
    );
    await recordChange(ctx.store, clockOf(ctx), {
      entity: contactId ? 'Contact' : 'Debt',
      kind: 'recordLenderPayment',
      entityId: contactId ?? String(input.debtId),
      args: { input, transactionId, paymentIds },
      base: null,
      effects: draft.effects,
      label: opLabel('lenderPayment', { name }),
      dependsOn: needs(
        contactId,
        input.debtId,
        input.accountId,
        input.categoryId,
        input.receiverId,
        ...((input.itemIds as string[] | undefined) ?? []),
        ...ledgers.map((l) => l.row.id),
      ),
    });
    return { transactionId, debtIds: split.byDebt.map((part) => part.debtId) };
  },
};
