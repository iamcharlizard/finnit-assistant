/**
 * One payment to a person on the device, as the API records it
 * (`recordLenderPayment`): one expense movement, one debt payment per loan
 * it reaches, split with the same rules (`allocateToItems`). Installments
 * and scheduled payments show what was put on them at once; the server
 * works the rest out again when the change syncs.
 */
import {
  allocateToItems,
  planReopenMove,
  sortPayable,
  type ItemsAllocation,
  type LenderLoanItems,
} from '@finnit/rules/lender-payment';
import { toDateOnly } from '@finnit/rules/schedule';

import { opLabel } from '../labels';
import { Draft, type Row } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { LocalNotFoundError, type DebtLedger } from '../resolvers/debts';
import { num } from '../resolvers/finance';
import {
  freedOfItem,
  lenderItemById,
  lenderItems,
  lenderLoans,
} from '../resolvers/lender';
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
  /** An expense already recorded that is the payment (no new movement). */
  existing: Row | null = null,
): Promise<{ transactionId: string; paymentIds: Record<string, string> }> {
  const amount = existing ? num(existing.amount) : num(input.amount);
  const account = existing
    ? null
    : await draft.get('Account', String(input.accountId));
  if (!existing && (!account || account.userId !== ctx.userId))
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
    (existing ? undefined : (input.categoryId as string | undefined)) ??
    (touched.find((l) => l.expense?.categoryId)?.expense?.categoryId as
      | string
      | undefined) ??
    (await catalogCategoryId(ctx, LOAN_PAYMENTS_CATEGORY_KEY)) ??
    null;
  const date = dayIso(existing ? existing.txnDate : input.date);
  const now = ctx.now.toISOString();
  if (existing) {
    // A movement without a category takes the loan's (Loan Payments).
    if (!existing.categoryId && categoryId)
      draft.patch('Transaction', existing.id, {
        categoryId,
        categorySource: 'manual',
        updatedAt: now,
      });
  }
  const transactionId = existing?.id ?? ids.transactionId ?? ctx.uuid();
  if (!existing) {
    draft.put('Transaction', transactionId, {
      id: transactionId,
      userId: ctx.userId,
      accountId: account!.id,
      categoryId,
      categorySource: categoryId ? 'manual' : null,
      type: 'expense',
      amount,
      balanceEffect: -amount,
      currency: account!.currency,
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
    draft.patch('Account', account!.id, undefined, { balanceCurrent: -amount });
  }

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

/** One of the user's expenses that counts and pays nothing yet (the API's check). */
async function linkableMovement(draft: Draft, ctx: LocalContext, id: string) {
  const movement = await draft.get('Transaction', id);
  if (!movement || movement.userId !== ctx.userId)
    throw new LocalNotFoundError('Transaction not found');
  if (movement.type !== 'expense')
    throw new LocalRuleError('Only an expense can pay a loan');
  if (movement.cancelledAt || movement.isPending)
    throw new LocalRuleError(
      'A cancelled or pending movement cannot pay a loan',
    );
  const pays =
    (await draft.list('DebtPayment', { transactionId: id })).length > 0 ||
    (await draft.list('RecurringOccurrence', { transactionId: id })).length > 0;
  if (pays)
    throw new LocalRuleError(
      'This movement already pays something else',
      'CONFLICT',
    );
  return movement;
}

/** A scheduled payment back to open (missed when its date passed). */
function reopenOccurrenceRow(
  ctx: LocalContext,
  draft: Draft,
  occurrence: Row,
  virtual: boolean,
) {
  const due = String(occurrence.dueDate).slice(0, 10);
  const set = {
    status: due < ctx.today ? 'missed' : 'upcoming',
    paidAt: null,
    matchedBy: null,
    transactionId: null,
    paidAmount: 0,
    updatedAt: ctx.now.toISOString(),
  };
  if (virtual)
    draft.put('RecurringOccurrence', occurrence.id, { ...occurrence, ...set });
  else draft.patch('RecurringOccurrence', occurrence.id, set);
}

export const lenderCommands: Record<string, RootResolver> = {
  /**
   * reopenLenderPayment on the device: the item's money moves to the
   * person's other open items with the API's rules (`planReopenMove`).
   */
  async reopenLenderPayment(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const item = await lenderItemById(draft, ctx, String(input.itemId));
    if (!item)
      throw new LocalRuleError(
        "Only a personal loan's payment moves its money",
      );
    const { freed, allocations } = await freedOfItem(draft, item);
    const amount = cents(freed.reduce((sum, f) => sum + f.amount, 0));
    const ledgers = await lenderLoans(draft, ctx, item.target);
    const loans = await lenderItems(draft, ctx, ledgers);
    const open = loans
      .flatMap((loan) => loan.items)
      .filter((i) => !item.ids.includes(i.id));
    const byId = new Map(open.map((i) => [i.id, i]));
    const plan =
      amount > 0
        ? planReopenMove({
            freed,
            items: open,
            itemIds: (input.itemIds as string[] | undefined) ?? [],
            receiverId: (input.receiverId as string | undefined) ?? null,
            extras: loans.map((loan) => ({
              debtId: loan.debtId,
              amount: loan.extra,
            })),
          })
        : null;
    if (plan?.error) {
      const left = plan.error === 'nothingToReceive' ? amount : plan.leftover;
      throw new LocalRuleError(
        `Lender payment: ${plan.error} (${left})`,
        'LENDER_PAYMENT_SPLIT',
      );
    }
    const now = ctx.now.toISOString();
    const touched = new Set<string>([item.debt.id]);
    const expenseOf = async (debtId: string) =>
      (await draft.list('RecurringExpense', { debtId }))[0] ?? null;
    /** What a date's scheduled payment of a loan gets (or loses). */
    const onDate = async (
      debtId: string,
      day: string | null,
      given: number,
    ) => {
      if (!day) return;
      const expense = await expenseOf(debtId);
      if (!expense) return;
      const o = (
        await draft.list('RecurringOccurrence', {
          recurringExpenseId: expense.id,
        })
      ).find(
        (x) => String(x.originalDueDate ?? x.dueDate).slice(0, 10) === day,
      );
      if (!o) return;
      if (given < 0) {
        if (o.status === 'paid' || num(o.paidAmount) > 0)
          reopenOccurrenceRow(ctx, draft, o, false);
        return;
      }
      if (o.status !== 'upcoming' && o.status !== 'missed') return;
      draft.patch(
        'RecurringOccurrence',
        o.id,
        { updatedAt: now },
        { paidAmount: given },
      );
      if (num(o.paidAmount) + given + CENT / 2 >= num(o.expectedAmount))
        await settle(ctx, draft, o.id);
    };

    // Off the reopened items.
    for (const a of allocations) {
      draft.delete('DebtPaymentAllocation', a.id);
      if (a.installmentId)
        draft.patch(
          'DebtChargeInstallment',
          String(a.installmentId),
          { updatedAt: now },
          { paidAmount: -num(a.amount) },
        );
    }
    if (item.occurrence)
      reopenOccurrenceRow(ctx, draft, item.occurrence, item.virtual);
    if (item.kind === 'installment' && !item.occurrence) {
      for (const id of item.ids) {
        const row = await draft.get('DebtChargeInstallment', id);
        await onDate(
          item.debt.id,
          row?.dueDate ? String(row.dueDate).slice(0, 10) : null,
          -1,
        );
      }
    }

    // Onto the others.
    const elsewhere = new Map<string, string>();
    for (const move of plan?.moves ?? []) {
      touched.add(move.toDebtId);
      let paymentId = move.paymentId;
      if (move.toDebtId !== move.fromDebtId) {
        const key = `${move.paymentId}:${move.toDebtId}`;
        let id = elsewhere.get(key);
        if (!id) {
          const from = (await draft.get('DebtPayment', move.paymentId))!;
          const [same] = from.transactionId
            ? await draft.list('DebtPayment', {
                debtId: move.toDebtId,
                transactionId: from.transactionId,
              })
            : [];
          id = same?.id ?? ctx.uuid();
          if (!same)
            draft.put('DebtPayment', id, {
              id,
              debtId: move.toDebtId,
              transactionId: from.transactionId ?? null,
              isHistorical: Boolean(from.isHistorical),
              amount: 0,
              date: from.date,
              chargeId: null,
              createdAt: now,
              updatedAt: now,
              version: 1,
            });
          elsewhere.set(key, id);
        }
        paymentId = id;
        draft.patch(
          'DebtPayment',
          paymentId,
          { updatedAt: now },
          { amount: move.amount },
        );
        draft.patch(
          'DebtPayment',
          move.paymentId,
          { updatedAt: now },
          { amount: -move.amount },
        );
      }
      if (!move.itemId) continue;
      const target = byId.get(move.itemId)!;
      const allocationId = ctx.uuid();
      draft.put('DebtPaymentAllocation', allocationId, {
        id: allocationId,
        paymentId,
        installmentId: target.kind === 'installment' ? target.id : null,
        occurrenceId: target.kind === 'occurrence' ? target.id : null,
        amount: move.amount,
        createdAt: now,
        updatedAt: now,
        version: 1,
      });
      if (target.kind === 'installment') {
        draft.patch(
          'DebtChargeInstallment',
          target.id,
          { updatedAt: now },
          { paidAmount: move.amount },
        );
        await onDate(target.debtId, target.dueDate, move.amount);
      } else {
        draft.patch(
          'RecurringOccurrence',
          target.id,
          { updatedAt: now },
          { paidAmount: move.amount },
        );
        if (move.settles) await settle(ctx, draft, target.id);
      }
    }
    // A payment whose money all went to another loan (the API deletes it).
    for (const move of plan?.moves ?? []) {
      if (move.toDebtId === move.fromDebtId) continue;
      const left = await draft.get('DebtPayment', move.paymentId);
      if (left && num(left.amount) <= CENT / 2)
        draft.delete('DebtPayment', left.id);
    }
    for (const debtId of touched) await syncDebtStatus(draft, debtId);

    const name = String(
      (item.target.contactId
        ? (await draft.get('Contact', item.target.contactId))?.name
        : null) ??
        item.debt.lenderName ??
        item.debt.name ??
        '',
    );
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'Debt',
      kind: 'reopenLenderPayment',
      entityId: item.debt.id,
      args: { input },
      base: null,
      effects: draft.effects,
      label: opLabel('lenderReopen', { name }),
      dependsOn: needs(
        input.itemId,
        input.receiverId,
        ...((input.itemIds as string[] | undefined) ?? []),
        ...[...touched],
      ),
    });
    return {
      debtIds: [...touched],
      moved: plan?.amount ?? 0,
      reopenedIds: item.ids,
    };
  },

  async recordLenderPayment(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const existing = input.transactionId
      ? await linkableMovement(draft, ctx, String(input.transactionId))
      : null;
    const amount = existing ? num(existing.amount) : num(input.amount);
    if (!(amount > 0))
      throw new LocalRuleError('The payment must be greater than 0');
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
      {},
      existing,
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
      // An existing movement travels in the input; a new one's id apart.
      args: existing
        ? { input, paymentIds }
        : { input, transactionId, paymentIds },
      base: null,
      effects: draft.effects,
      label: opLabel('lenderPayment', { name }),
      dependsOn: needs(
        contactId,
        input.debtId,
        input.accountId,
        input.categoryId,
        input.receiverId,
        input.transactionId,
        ...((input.itemIds as string[] | undefined) ?? []),
        ...ledgers.map((l) => l.row.id),
      ),
    });
    return { transactionId, debtIds: split.byDebt.map((part) => part.debtId) };
  },
};
