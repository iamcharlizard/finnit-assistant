/**
 * Debts changed on the device. Payments, moved payments, historical
 * payments and simple debts work as the API does them (same rules, same
 * rows). Loans' terms and charges are the server's (they rebuild the
 * schedule): those changes wait in the outbox with what the device can
 * show meanwhile (the loan, the charge, the new name), and the server's
 * full result arrives with the next sync.
 */
import { opLabel, type OpLabel } from '../labels';
import { appliedEffect, effectOf, notCounted } from '@finnit/rules/balance-effect';
import { allocatePayment } from '@finnit/rules/loan-math';
import {
  defaultFirstMonth,
  installmentDateFits,
  installmentsTotal,
  isInstallmentPaid,
  moveInstallment,
  onPaymentDay,
  planInstallments,
  planPersonalInstallments,
  rebuildInstallments,
  spreadDifference,
  type InstallmentRow,
  type StoredPlan,
} from '@finnit/rules/charge-installments';
import { paysByInstallments } from '@finnit/rules/lender-payment';
import { lenderItems } from '../resolvers/lender';
import { splitLenderPayment, writeLenderPayment } from './lender';
import { isScheduledByCharges } from '@finnit/rules/debt-ledger';
import { addDays, dueDatesAfter, dueDatesBetween, toDateOnly } from '@finnit/rules/schedule';

import { Draft, readerOf, type Row } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { apiToday, balanceOfLedger, dateOf, LocalNotFoundError, requireDebt, showDebt, storedSchedule, type DebtLedger } from '../resolvers/debts';
import { num } from '../resolvers/finance';
import { reversalCredit } from '../resolvers/installments-reversal';
import { loanAmounts, LocalRuleError, occurrenceById, occurrenceKey, ruleOf } from '../resolvers/recurring';
import type { RowData } from '../types';
import {
  applyPayment,
  catalogCategoryId,
  clockOf,
  INSTALLMENT_PAYMENTS_CATEGORY_KEY,
  LOAN_PAYMENTS_CATEGORY_KEY,
  needs,
  refreshNextDueDate,
  syncDebtStatus,
} from './recurring';

type Input = Record<string, unknown>;

const MAX_ANNUAL_RATE = 1000;
const CENT = 0.01;
/** Days after a payment's date an open scheduled payment may still be its match. */
const PAYMENT_MATCH_DAYS = 20;
const cents = (n: number) => Math.round(n * 100) / 100;
const dayIso = (value: unknown) => toDateOnly(new Date(String(value))).toISOString();
const optional = <T>(value: T | undefined): T | null => (value === undefined ? null : value);

const overpayment = (amount: number, balance: number) =>
  new LocalRuleError(`Payment amount (${amount}) exceeds remaining debt balance (${balance})`, 'DEBT_OVERPAYMENT');

/** The default category of a loan's payments. */
const paymentCategoryId = (ctx: LocalContext, loanType: unknown) =>
  catalogCategoryId(
    ctx,
    loanType === 'purchase_financing' || loanType === 'card_installments' ? INSTALLMENT_PAYMENTS_CATEGORY_KEY : LOAN_PAYMENTS_CATEGORY_KEY,
  );

/** Marks an occurrence paid inside a bigger change (the API's markPaidInTransaction). */
async function markPaidWithin(ctx: LocalContext, draft: Draft, occurrenceId: string, transactionId: string | null) {
  const { occurrence, expense, virtual } = await occurrenceById(draft, ctx, occurrenceId);
  if (occurrence.status === 'paid') return;
  await applyPayment(ctx, draft, occurrence, expense, virtual, transactionId);
}

/**
 * The debt's scheduled payment this movement pays: the given one, else the
 * oldest open one due by `date` + a few days.
 */
async function payScheduled(ctx: LocalContext, draft: Draft, debtId: string, transactionId: string, date: string, occurrenceId?: string) {
  const [expense] = await draft.list('RecurringExpense', { debtId });
  if (occurrenceId) {
    const found = await occurrenceById(draft, ctx, occurrenceId).catch(() => null);
    if (!found || found.expense.debtId !== debtId) throw new LocalNotFoundError('Scheduled payment not found');
    return markPaidWithin(ctx, draft, occurrenceId, transactionId);
  }
  if (!expense) return;
  const limit = new Date(new Date(date).getTime() + PAYMENT_MATCH_DAYS * 86_400_000).toISOString();
  const [next] = (await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id }))
    .filter((o) => (o.status === 'upcoming' || o.status === 'missed') && String(o.dueDate) <= limit)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  if (next) await markPaidWithin(ctx, draft, next.id, transactionId);
}

/** Splits a payment over chosen scheduled payments (the API's allocate). */
async function allocate(ctx: LocalContext, draft: Draft, debtId: string, paymentId: string, input: Input) {
  const ids = new Set((input.occurrenceIds as string[] | undefined) ?? []);
  const [expense] = await draft.list('RecurringExpense', { debtId });
  const open = expense
    ? (await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id }))
        .filter((o) => o.status === 'upcoming' || o.status === 'missed')
        .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
    : [];
  const byId = new Map(open.map((o) => [o.id, o]));
  if ([...ids].some((id) => !byId.has(id))) throw new LocalNotFoundError('Scheduled payment not found');
  const row = (o: Row) => ({ id: o.id, due: cents(num(o.expectedAmount) - num(o.paidAmount)) });
  const { allocations } = allocatePayment(
    num(input.amount),
    open.filter((o) => ids.has(o.id)).map(row),
    open.filter((o) => !ids.has(o.id)).map(row),
    input.surplus === 'next' ? 'next' : 'balance',
  );
  const now = ctx.now.toISOString();
  for (const part of allocations) {
    const id = ctx.uuid();
    draft.put('DebtPaymentAllocation', id, { id, paymentId, occurrenceId: part.id, amount: part.amount, createdAt: now, updatedAt: now, version: 1 });
    draft.patch('RecurringOccurrence', part.id, { updatedAt: now }, { paidAmount: part.amount });
    if (part.settles) await markPaidWithin(ctx, draft, part.id, null);
  }
}

/** Removes a deposit movement and its effect on the account's balance. */
async function deleteDeposit(draft: Draft, transactionId: string) {
  const txn = await draft.get('Transaction', transactionId);
  if (!txn) return;
  const effect = effectOf({ type: txn.type as 'income', amount: num(txn.amount), balanceEffect: txn.balanceEffect as number | null });
  const applied = appliedEffect(effect, notCounted({ isPending: Boolean(txn.isPending), cancelledAt: txn.cancelledAt as string | null }));
  if (applied !== 0) draft.patch('Account', String(txn.accountId), undefined, { balanceCurrent: -applied });
  draft.delete('Transaction', transactionId);
}

function debtRow(ctx: LocalContext, id: string, input: Input, extra: RowData = {}): Row {
  const now = ctx.now.toISOString();
  return {
    id,
    userId: ctx.userId,
    name: String(input.name ?? '').trim(),
    description: (typeof input.description === 'string' && input.description.trim()) || null,
    kind: input.kind,
    principal: num(input.principal),
    interestRateAnnual: optional(input.interestRateAnnual),
    minPaymentAmount: optional(input.minPaymentAmount),
    startDate: input.startDate ? dayIso(input.startDate) : null,
    dueDate: input.dueDate ? dayIso(input.dueDate) : null,
    linkedAccountId: optional(input.linkedAccountId),
    loanType: optional(input.loanType),
    status: 'active',
    lenderName: (typeof input.lenderName === 'string' && input.lenderName.trim()) || null,
    lenderContactId: optional(input.lenderContactId),
    lendingMethod: optional(input.lendingMethod),
    paymentFrequency: optional(input.paymentFrequency),
    installmentsTotal: optional(input.installmentsTotal),
    installmentAmount: optional(input.installmentAmount),
    totalToRepay: optional(input.totalToRepay),
    interestMode: optional(input.interestMode),
    includesVat: Boolean(input.includesVat),
    openingFee: optional(input.openingFee),
    periodicFee: optional(input.periodicFee),
    destination: optional(input.destination),
    depositAddsToBalance: input.depositAddsToBalance === undefined ? true : Boolean(input.depositAddsToBalance),
    disbursementTransactionId: null,
    purchaseTransactionId: optional(input.purchaseTransactionId),
    reversalTransactionId: optional(input.reversalTransactionId),
    purposeCategoryId: optional(input.purposeCategoryId),
    createdAt: now,
    updatedAt: now,
    version: 1,
    ...extra,
  };
}

/**
 * `cardBalance` is only for a card purchase in installments without its
 * expense or reversal, on a card no bank connection updates (the API's
 * `cardPlanBalanceNotAllowed`).
 */
async function checkCardBalance(draft: Draft, input: Input) {
  const card = input.linkedAccountId ? await draft.get('Account', String(input.linkedAccountId)) : null;
  const allowed =
    input.loanType === 'card_installments' &&
    card?.type === 'credit' &&
    !input.purchaseTransactionId &&
    !input.reversalTransactionId &&
    (await draft.list('LinkedAccount', { accountId: card.id })).length === 0;
  if (!allowed) throw new LocalRuleError('cardPlanBalanceNotAllowed');
}

function validateRate(rate: unknown) {
  if (rate !== null && rate !== undefined && !(num(rate) >= 0 && num(rate) <= MAX_ANNUAL_RATE)) {
    throw new LocalRuleError(`The annual interest rate must be between 0 and ${MAX_ANNUAL_RATE}`);
  }
}

/** The fields a charge keeps from its input (the server computes its terms). */
function chargeFields(input: Input): RowData {
  const set: RowData = {};
  for (const field of [
    'description',
    'principal',
    'installments',
    'installmentsPaid',
    'interestMode',
    'interestRateAnnual',
    'includesVat',
    'destination',
    'depositAddsToBalance',
    'purposeCategoryId',
    'lendingMethod',
    'paymentDay',
  ]) {
    if (input[field] !== undefined) set[field] = input[field];
  }
  if (input.date) set.date = dayIso(input.date);
  if (input.firstPaymentDate) set.firstPaymentDate = dayIso(input.firstPaymentDate);
  // A personal loan's deadline is one installment due on it; at months on
  // the card's payment day, the first is that day of the first month.
  if (input.dueDate) {
    set.installments = 1;
    set.firstPaymentDate = dayIso(input.dueDate);
    set.paymentDay = null;
  } else if (input.paymentDay && input.installments) {
    const month = input.firstPaymentDate
      ? toDateOnly(new Date(String(input.firstPaymentDate)))
      : defaultFirstMonth(toDateOnly(new Date(String(input.date))));
    set.paymentDay = num(input.paymentDay);
    set.firstPaymentDate = onPaymentDay(month, num(input.paymentDay)).toISOString();
  } else if (input.installments !== undefined) {
    set.paymentDay = null;
  }
  if (input.totalToRepay !== undefined && input.totalToRepay !== null) set.totalToRepay = num(input.totalToRepay);
  else if (input.installmentAmount && input.installments) set.totalToRepay = cents(num(input.installmentAmount) * num(input.installments));
  else if (input.principal !== undefined) set.totalToRepay = num(input.principal);
  return set;
}

async function record(
  ctx: LocalContext,
  draft: Draft,
  change: { entity: string; kind: string; entityId: string; args: Input | null; label: OpLabel; dependsOn: unknown[]; versioned?: boolean },
) {
  await recordChange(ctx.store, clockOf(ctx), {
    entity: change.entity,
    kind: change.kind,
    entityId: change.entityId,
    args: change.args,
    base: change.versioned ? await ctx.store.getBase(change.entity, change.entityId) : null,
    effects: draft.effects,
    label: change.label,
    dependsOn: needs(...change.dependsOn),
  });
}


// ── Stored installments of financed purchases ───────────────────────────

/** Due dates (as times) of the loan's payments really paid: with a movement, or in part. */
async function paidDueDates(draft: Draft, expenseId: string): Promise<Set<number>> {
  const occurrences = await draft.list('RecurringOccurrence', { recurringExpenseId: expenseId });
  return new Set(
    occurrences
      .filter((o) => (o.status === 'paid' && o.transactionId) || num(o.paidAmount) > 0)
      .map((o) => dateOf(o.originalDueDate ?? o.dueDate)!.getTime()),
  );
}

/** Writes installments of a charge the way the API does (`writeInstallments`). */
async function writeInstallments(
  draft: Draft,
  ctx: LocalContext,
  chargeId: string,
  rows: StoredPlan[],
  remove: string[] = [],
  editedAt?: string | null,
) {
  for (const id of remove) draft.delete('DebtChargeInstallment', id);
  const now = ctx.now.toISOString();
  for (const row of rows) {
    const current = await draft.get('DebtChargeInstallment', row.id);
    const values = { number: row.number, dueDate: row.dueDate ? row.dueDate.toISOString() : null, amount: row.amount };
    if (!current) {
      draft.put('DebtChargeInstallment', row.id, {
        id: row.id,
        chargeId,
        ...values,
        paidAmount: row.paidAmount ?? 0,
        editedAt: editedAt ?? null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      });
    } else if (
      (dateOf(current.dueDate)?.getTime() ?? null) !== (row.dueDate?.getTime() ?? null) ||
      num(current.amount) !== row.amount ||
      num(current.number) !== row.number ||
      (editedAt === null && current.editedAt)
    ) {
      draft.patch('DebtChargeInstallment', row.id, {
        ...values,
        ...(editedAt !== undefined && { editedAt }),
        updatedAt: now,
      });
    }
  }
}

/**
 * A charge's installments after it was added or its terms changed (the
 * API's syncChargeInstallments): built from the terms, the paid ones kept.
 */
async function syncChargeInstallments(draft: Draft, ctx: LocalContext, ledger: DebtLedger, chargeId: string, rebuild: boolean) {
  const charge = await draft.get('DebtCharge', chargeId);
  if (!charge) return;
  const existing = (await draft.list('DebtChargeInstallment', { chargeId })).sort((a, b) => num(a.number) - num(b.number));
  const installmentAmount =
    ledger.row.installmentAmount === null || ledger.row.installmentAmount === undefined ? null : num(ledger.row.installmentAmount);
  const scheduled = isScheduledByCharges({ loanType: ledger.row.loanType === undefined ? null : (ledger.row.loanType as string | null), installmentAmount });
  if (ledger.row.loanType === 'personal' && paysByInstallments({ installmentAmount })) {
    // A personal loan's debts: undated, one deadline, or on the card's day.
    const planned = planPersonalInstallments(ledger.expense ? ruleOf(ledger.expense) : null, chargeId, {
      date: dateOf(charge.date)!,
      firstPaymentDate: dateOf(charge.firstPaymentDate),
      totalToRepay: num(charge.totalToRepay),
      installments: charge.installments === null || charge.installments === undefined ? null : num(charge.installments),
      installmentsPaid: num(charge.installmentsPaid),
      paymentDay: charge.paymentDay === null || charge.paymentDay === undefined ? null : num(charge.paymentDay),
    });
    if (existing.length > 0 && !rebuild) return;
    const keep = new Set(planned.map((row) => row.id));
    // What was paid on them comes back from the server.
    await writeInstallments(
      draft,
      ctx,
      chargeId,
      planned,
      existing.filter((row) => !keep.has(row.id)).map((row) => row.id),
      existing.length > 0 ? null : undefined,
    );
    return;
  }
  if (!ledger.expense || !charge.installments || !scheduled) {
    for (const row of existing) draft.delete('DebtChargeInstallment', row.id);
    return;
  }
  const rule = ruleOf(ledger.expense);
  const terms = {
    date: dateOf(charge.date)!,
    firstPaymentDate: dateOf(charge.firstPaymentDate),
    totalToRepay: num(charge.totalToRepay),
    installments: num(charge.installments),
    installmentsPaid: num(charge.installmentsPaid),
  };
  if (existing.length === 0) {
    await writeInstallments(draft, ctx, chargeId, planInstallments(rule, chargeId, terms));
    return;
  }
  if (!rebuild) return;
  const { rows, remove } = rebuildInstallments(rule, chargeId, terms, storedSchedule(existing), await paidDueDates(draft, ledger.expense.id));
  await writeInstallments(draft, ctx, chargeId, rows, remove, null);
}

/** Open scheduled payments of a loan priced again from its charges' installments. */
async function repriceLoanPayments(draft: Draft, expense: Row) {
  const amounts = await loanAmounts(draft, expense);
  if (!amounts) return;
  for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id })) {
    if (o.status !== 'upcoming') continue;
    const amount = amounts.get(dateOf(o.originalDueDate ?? o.dueDate)!.getTime());
    if (amount !== undefined && amount !== num(o.expectedAmount)) draft.patch('RecurringOccurrence', o.id, { expectedAmount: amount });
  }
}

/** Whether a charge's edit changes when or how much its installments are (the API's termsChanged). */
function termsChanged(before: Row, after: RowData): boolean {
  const time = (v: unknown) => (v ? dateOf(v)!.getTime() : null);
  const same = (field: string, read: (v: unknown) => unknown) => after[field] === undefined || read(after[field]) === read(before[field]);
  return !(
    same('date', time) &&
    same('totalToRepay', (v) => (v === null || v === undefined ? null : num(v))) &&
    same('installments', (v) => (v === null || v === undefined ? null : num(v))) &&
    same('installmentsPaid', (v) => num(v ?? 0)) &&
    same('paymentDay', (v) => (v === null || v === undefined ? null : num(v))) &&
    same('firstPaymentDate', time)
  );
}

export const debtCommands: Record<string, RootResolver> = {
  async recordDebtPayment(args, ctx) {
    const input = args.input as Input;
    const amount = num(input.amount);
    if (!(amount > 0)) throw new LocalRuleError('The payment must be greater than 0');
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, String(input.debtId));
    const debt = ledger.row;
    const balance = balanceOfLedger(ledger);
    if (amount > balance + CENT) throw overpayment(amount, balance);
    const account = await draft.get('Account', String(input.accountId));
    if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Account not found');

    const installmentAmount = debt.installmentAmount === null || debt.installmentAmount === undefined ? null : num(debt.installmentAmount);
    if (debt.loanType === 'personal' && paysByInstallments({ installmentAmount })) {
      // Its payments go to its debts' installments (the API maps it the same way).
      const chosen = [...((input.occurrenceIds as string[] | undefined) ?? []), ...(input.occurrenceId ? [String(input.occurrenceId)] : [])];
      const preferDates = await Promise.all(
        chosen.map(async (id) => {
          const { occurrence, expense } = await occurrenceById(draft, ctx, id);
          if (expense.debtId !== debt.id) throw new LocalNotFoundError('Scheduled payment not found');
          return String(occurrence.originalDueDate ?? occurrence.dueDate).slice(0, 10);
        }),
      );
      const loans = await lenderItems(draft, ctx, [ledger]);
      const split = splitLenderPayment(loans, { amount }, { fill: true, preferDates });
      const ids = { transactionId: ctx.uuid(), paymentIds: { [debt.id]: ctx.uuid() } };
      await writeLenderPayment(ctx, draft, [ledger], loans, split, input, ids);
      await record(ctx, draft, {
        entity: 'Debt',
        kind: 'recordPayment',
        entityId: debt.id,
        args: { input, transactionId: ids.transactionId, paymentId: ids.paymentIds[debt.id] },
        label: opLabel('debtPayment', { name: String(debt.name) }),
        dependsOn: [debt.id, account.id, input.categoryId, input.occurrenceId, ...chosen],
      });
      return showDebt(readerOf(ctx), ctx, debt.id);
    }
    const date = dayIso(input.date);
    const categoryId =
      (input.categoryId as string | undefined) ??
      (ledger.expense?.categoryId as string | null | undefined) ??
      (debt.kind === 'loan' ? await paymentCategoryId(ctx, debt.loanType) : null) ??
      null;
    const transactionId = ctx.uuid();
    const paymentId = ctx.uuid();
    const now = ctx.now.toISOString();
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
      description: debt.name,
      merchantName: debt.lenderName ?? debt.name,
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
    draft.put('DebtPayment', paymentId, {
      id: paymentId,
      debtId: debt.id,
      transactionId,
      isHistorical: false,
      amount,
      date,
      chargeId: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    if (input.occurrenceIds) await allocate(ctx, draft, debt.id, paymentId, input);
    else await payScheduled(ctx, draft, debt.id, transactionId, date, input.occurrenceId as string | undefined);
    await syncDebtStatus(draft, debt.id);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'recordPayment',
      entityId: debt.id,
      args: { input, transactionId, paymentId },
      label: opLabel('debtPayment', { name: String(debt.name) }),
      dependsOn: [debt.id, account.id, input.categoryId, input.occurrenceId, ...((input.occurrenceIds as string[] | undefined) ?? [])],
    });
    return showDebt(readerOf(ctx), ctx, debt.id);
  },

  async createDebtPayment(args, ctx) {
    const input = args.input as Input;
    const amount = num(input.amount);
    if (!(amount > 0)) throw new LocalRuleError('The payment must be greater than 0');
    const isHistorical = Boolean(input.isHistorical);
    const transactionId = (input.transactionId as string | undefined) ?? null;
    if (isHistorical === Boolean(transactionId)) {
      throw new LocalRuleError('A payment needs the movement that paid it, unless it is historical');
    }
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, String(input.debtId));
    if (transactionId) {
      const txn = await draft.get('Transaction', transactionId);
      if (!txn || txn.userId !== ctx.userId) throw new LocalNotFoundError('Transaction not found');
    }
    const balance = balanceOfLedger(ledger);
    if (amount > balance) throw overpayment(amount, balance);
    const paymentId = ctx.uuid();
    const date = dayIso(input.date);
    const now = ctx.now.toISOString();
    const payment = { id: paymentId, debtId: ledger.row.id, transactionId, isHistorical, amount, date, chargeId: null };
    draft.put('DebtPayment', paymentId, { ...payment, createdAt: now, updatedAt: now, version: 1 });
    if (transactionId) await payScheduled(ctx, draft, ledger.row.id, transactionId, date);
    await syncDebtStatus(draft, ledger.row.id);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'createPayment',
      entityId: ledger.row.id,
      args: { input, paymentId },
      label: opLabel('debtPayment', { name: String(ledger.row.name) }),
      dependsOn: [ledger.row.id, transactionId],
    });
    return payment;
  },

  async rescheduleLoanPayment(args, ctx) {
    const draft = new Draft(ctx);
    const { occurrence, expense, virtual } = await occurrenceById(draft, ctx, String(args.occurrenceId));
    if (occurrence.status !== 'upcoming' && occurrence.status !== 'missed') throw new LocalRuleError('Only open payments can be moved');
    const dueDate = dayIso(args.dueDate);
    const original = String(occurrence.originalDueDate ?? occurrence.dueDate);
    if (dueDate !== original) {
      const taken = (await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id })).some(
        (o) => o.id !== occurrence.id && String(o.dueDate) === dueDate,
      );
      const day = new Date(dueDate);
      if (taken || dueDatesBetween(ruleOf(expense), day, day).length > 0) {
        throw new LocalRuleError('There is already a payment on that date', 'CONFLICT');
      }
    }
    const set: RowData = {
      dueDate,
      originalDueDate: dueDate === original ? null : original,
      updatedAt: ctx.now.toISOString(),
      // A missed payment moved ahead is open again.
      ...(occurrence.status === 'missed' && dueDate >= apiToday(ctx).toISOString() && { status: 'upcoming' }),
    };
    if (virtual) draft.put('RecurringOccurrence', occurrence.id, { ...occurrence, ...set });
    else draft.patch('RecurringOccurrence', occurrence.id, set);
    await refreshNextDueDate(ctx, draft, expense.id);
    if (!expense.debtId) throw new LocalNotFoundError('Debt not found');
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'RecurringOccurrence',
      kind: 'reschedule',
      entityId: occurrence.id,
      args: { ...occurrenceKey(occurrence), dueDate },
      base: virtual ? null : await ctx.store.getBase('RecurringOccurrence', occurrence.id),
      effects: draft.effects,
      label: opLabel('paymentMoved', { name: String(expense.name), day: dueDate.slice(0, 10) }),
      dependsOn: needs(occurrence.id, expense.id),
    });
    return showDebt(readerOf(ctx), ctx, String(expense.debtId));
  },

  async deleteHistoricalDebtPayment(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const payment = await draft.get('DebtPayment', id);
    const debt = payment ? await draft.get('Debt', String(payment.debtId)) : null;
    if (!payment || !debt || debt.userId !== ctx.userId) throw new LocalNotFoundError('Payment not found');
    if (payment.transactionId) {
      throw new LocalRuleError('Only historical payments can be deleted; reopen the scheduled payment instead');
    }
    // An installment of a charge paid before registering it rebuilds the
    // charge's schedule: the server's job.
    if (payment.chargeId) throw new Error('OFFLINE_UNSUPPORTED');
    draft.delete('DebtPayment', id);
    await syncDebtStatus(draft, debt.id);
    await record(ctx, draft, {
      entity: 'DebtPayment',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('historicalPaymentDeleted', { name: String(debt.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },

  async createDebt(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    if (input.linkedAccountId) {
      const account = await draft.get('Account', String(input.linkedAccountId));
      if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Linked account not found');
    }
    // "Agregar ahí": the server adds it to that loan.
    if (input.loanType && input.mergeIntoDebtId) {
      const target = await requireDebt(draft, ctx, String(input.mergeIntoDebtId));
      await record(ctx, draft, {
        entity: 'Debt',
        kind: 'create',
        entityId: target.row.id,
        args: { input },
        label: opLabel('addedToLoan', { name: String(target.row.name) }, true),
        dependsOn: [target.row.id, input.paymentAccountId, input.depositAccountId],
      });
      return showDebt(readerOf(ctx), ctx, target.row.id);
    }
    if (!input.loanType) {
      if (!(num(input.principal) > 0)) throw new LocalRuleError('The principal must be greater than 0');
      validateRate(input.interestRateAnnual);
    } else if (input.kind !== 'loan') {
      throw new LocalRuleError('Only loans have a loan type');
    }
    // "¿Lo que falta ya está en el saldo de la tarjeta?" (a standalone card
    // purchase in installments on a manual card): 'included' only marks
    // the day; 'add' also records the card's adjustment, which is the
    // server's.
    const extra: RowData = {};
    if (input.cardBalance) {
      if (input.cardBalance !== 'included') throw new Error('OFFLINE_UNSUPPORTED');
      await checkCardBalance(draft, input);
      extra.cardBalanceFrom = dayIso(ctx.today);
    }
    const id = ctx.uuid();
    // A loan's schedule, charges and deposit are the server's: the device
    // shows the loan with what it owes until the next sync brings them.
    draft.put('Debt', id, debtRow(ctx, id, input, extra));
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'create',
      entityId: id,
      args: { input },
      label: input.loanType ? opLabel('newLoan', { name: String(input.name) }, true) : opLabel('newDebt', { name: String(input.name) }),
      dependsOn: [
        input.linkedAccountId,
        input.paymentAccountId,
        input.depositAccountId,
        input.categoryId,
        input.purposeCategoryId,
        input.lenderContactId,
        input.purchaseTransactionId,
        input.reversalTransactionId,
      ],
    });
    return showDebt(readerOf(ctx), ctx, id);
  },

  /**
   * Paso a meses: the bank's credit that reversed the plan's purchase (and
   * the plan's purchase when it has none). The server links the card's
   * installment charges when it syncs.
   */
  async linkInstallmentsReversal(args, ctx) {
    const debtId = String(args.debtId);
    const transactionId = String(args.transactionId);
    const purchaseId = typeof args.purchaseTransactionId === 'string' && args.purchaseTransactionId ? args.purchaseTransactionId : null;
    const draft = new Draft(ctx);
    const { row: plan } = await requireDebt(draft, ctx, debtId);
    if (plan.loanType !== 'card_installments') throw new LocalNotFoundError('Purchase in installments not found');
    const credit = await reversalCredit(draft, ctx, transactionId);
    if (credit.accountId !== plan.linkedAccountId) throw new LocalRuleError("The reversal must be a credit on the purchase's card");
    const others = (await draft.list('Debt', { reversalTransactionId: transactionId })).filter((d) => d.id !== debtId);
    if (others.length > 0) throw new LocalRuleError('This credit is already the reversal of another purchase', 'CONFLICT');
    if (plan.reversalTransactionId && plan.reversalTransactionId !== transactionId) {
      throw new LocalRuleError('This purchase already has its reversal; unlink it first', 'CONFLICT');
    }
    const set: RowData = { reversalTransactionId: transactionId, updatedAt: ctx.now.toISOString() };
    if (purchaseId && !plan.purchaseTransactionId) {
      const purchase = await draft.get('Transaction', purchaseId);
      if (!purchase || purchase.userId !== ctx.userId) throw new LocalNotFoundError('Transaction not found');
      if (purchase.type !== 'expense' || purchase.accountId !== plan.linkedAccountId) {
        throw new LocalRuleError('The purchase must be an expense on the same card');
      }
      if ((await draft.list('Debt', { purchaseTransactionId: purchaseId })).length > 0) {
        throw new LocalRuleError('This expense is already the purchase of another plan', 'CONFLICT');
      }
      set.purchaseTransactionId = purchaseId;
    }
    draft.patch('Debt', debtId, set);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'linkInstallmentsReversal',
      entityId: debtId,
      args: { transactionId, purchaseTransactionId: purchaseId },
      label: opLabel('installmentsReversalLinked', { name: String(plan.name) }, true),
      dependsOn: [debtId, transactionId, purchaseId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, debtId);
  },

  /** The credit counts as a payment to the card again; links stay. */
  async unlinkInstallmentsReversal(args, ctx) {
    const debtId = String(args.debtId);
    const draft = new Draft(ctx);
    const { row: plan } = await requireDebt(draft, ctx, debtId);
    if (plan.loanType !== 'card_installments') throw new LocalNotFoundError('Purchase in installments not found');
    if (!plan.reversalTransactionId) throw new LocalRuleError('This purchase has no reversal linked');
    draft.patch('Debt', debtId, { reversalTransactionId: null, updatedAt: ctx.now.toISOString() });
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'unlinkInstallmentsReversal',
      entityId: debtId,
      args: null,
      label: opLabel('installmentsReversalUnlinked', { name: String(plan.name) }),
      dependsOn: [debtId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, debtId);
  },

  async updateDebt(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, id);
    if (input.name !== undefined && input.name !== null && !String(input.name).trim()) throw new LocalRuleError('The name cannot be empty');
    if (input.principal !== undefined && input.principal !== null) {
      if (!(num(input.principal) > 0)) throw new LocalRuleError('The principal must be greater than 0');
      if (ledger.row.totalToRepay !== null && ledger.row.totalToRepay !== undefined) {
        throw new LocalRuleError('The principal of a loan with terms cannot change');
      }
      const paid = ledger.payments.reduce((sum, p) => sum + num(p.amount), 0);
      const charges = ledger.charges.reduce((sum, c) => sum + num(c.totalToRepay), 0);
      if (num(input.principal) + charges < paid) throw new LocalRuleError(`The principal cannot be less than what has been paid (${paid})`);
    }
    validateRate(input.interestRateAnnual);
    if (input.minPaymentAmount !== undefined && input.minPaymentAmount !== null && !(num(input.minPaymentAmount) > 0)) {
      throw new LocalRuleError('The minimum payment must be greater than 0');
    }
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    for (const field of ['name', 'kind', 'principal', 'interestRateAnnual', 'minPaymentAmount', 'linkedAccountId'] as const) {
      if (input[field] !== undefined) set[field] = input[field];
    }
    if (input.startDate !== undefined) set.startDate = input.startDate ? dayIso(input.startDate) : null;
    if (input.dueDate !== undefined) set.dueDate = input.dueDate ? dayIso(input.dueDate) : null;
    if (input.lenderName !== undefined) set.lenderName = (typeof input.lenderName === 'string' && input.lenderName.trim()) || null;
    if (input.purposeCategoryId !== undefined) set.purposeCategoryId = input.purposeCategoryId || null;
    draft.patch('Debt', id, set);
    await syncDebtStatus(draft, id);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('debtEdited', { name: String(set.name ?? ledger.row.name) }),
      dependsOn: [id, input.linkedAccountId, input.purposeCategoryId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, id);
  },

  async updateLoan(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, id);
    if (ledger.row.kind !== 'loan') throw new LocalNotFoundError('Debt not found');
    // Names and labels show at once; new amounts and terms come back from
    // the server, which recomputes the schedule.
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    if (typeof input.name === 'string' && input.name.trim()) set.name = input.name.trim();
    if (input.description !== undefined) set.description = (typeof input.description === 'string' && input.description.trim()) || null;
    if (input.lenderName !== undefined) set.lenderName = (typeof input.lenderName === 'string' && input.lenderName.trim()) || null;
    for (const field of ['lenderContactId', 'lendingMethod', 'purposeCategoryId', 'depositAddsToBalance'] as const) {
      if (input[field] !== undefined) set[field] = input[field];
    }
    draft.patch('Debt', id, set);
    const termsChanged = ['principal', 'installmentsTotal', 'startDate', 'openingFee', 'periodicFee'].some((f) => input[f] !== undefined);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'updateLoan',
      entityId: id,
      args: { input },
      label: opLabel('loanEdited', { name: String(set.name ?? ledger.row.name) }, termsChanged),
      dependsOn: [id, input.lenderContactId, input.purposeCategoryId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, id);
  },

  async addDebtCharge(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, String(input.debtId));
    if (!(num(input.principal) > 0)) throw new LocalRuleError('The principal must be greater than 0');
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    // What it adds to the balance shows now; its installments and deposit
    // come back from the server.
    draft.put('DebtCharge', id, {
      id,
      debtId: ledger.row.id,
      installments: null,
      installmentsPaid: 0,
      firstPaymentDate: null,
      interestMode: null,
      interestRateAnnual: null,
      includesVat: false,
      depositAddsToBalance: true,
      transactionId: null,
      purposeCategoryId: null,
      lendingMethod: null,
      description: null,
      ...chargeFields(input),
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    // Its installments, as the server builds them (same ids).
    await syncChargeInstallments(draft, ctx, ledger, id, false);
    if (ledger.expense) await repriceLoanPayments(draft, ledger.expense);
    await syncDebtStatus(draft, ledger.row.id);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'addCharge',
      entityId: ledger.row.id,
      // Its id: a resend doesn't add it twice, and the copy's row is the server's.
      args: { input, chargeId: id },
      label: opLabel('chargeAdded', { name: String(ledger.row.name) }, true),
      dependsOn: [ledger.row.id, input.depositAccountId, input.purposeCategoryId],
    });
    return showDebt(readerOf(ctx), ctx, ledger.row.id);
  },

  async updateDebtCharge(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const charge = await draft.get('DebtCharge', id);
    if (!charge) throw new LocalNotFoundError('Charge not found');
    const ledger = await requireDebt(draft, ctx, String(charge.debtId));
    const fields = chargeFields(input);
    draft.patch('DebtCharge', id, { ...fields, updatedAt: ctx.now.toISOString() });
    // New terms: its open installments are worked out again (paid ones stay).
    if (termsChanged(charge, fields)) {
      await syncChargeInstallments(draft, ctx, ledger, id, true);
      if (ledger.expense) await repriceLoanPayments(draft, ledger.expense);
    }
    await syncDebtStatus(draft, ledger.row.id);
    await record(ctx, draft, {
      entity: 'DebtCharge',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('chargeEdited', { name: String(ledger.row.name) }, true),
      dependsOn: [id, input.depositAccountId, input.purposeCategoryId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, ledger.row.id);
  },

  async deleteDebtCharge(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const charge = await draft.get('DebtCharge', id);
    if (!charge) throw new LocalNotFoundError('Charge not found');
    const ledger = await requireDebt(draft, ctx, String(charge.debtId));
    // Its installments paid before registering it go with it, and its deposit.
    for (const p of await draft.list('DebtPayment', { chargeId: id })) draft.delete('DebtPayment', p.id);
    for (const row of await draft.list('DebtChargeInstallment', { chargeId: id })) draft.delete('DebtChargeInstallment', row.id);
    draft.delete('DebtCharge', id);
    if (charge.transactionId) await deleteDeposit(draft, String(charge.transactionId));
    await syncDebtStatus(draft, ledger.row.id);
    await record(ctx, draft, {
      entity: 'DebtCharge',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('chargeDeleted', { name: String(ledger.row.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, ledger.row.id);
  },

  async updateCardInstallment(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const { occurrence, expense, virtual } = await occurrenceById(draft, ctx, String(input.occurrenceId));
    if (!expense.debtId) throw new LocalNotFoundError('Debt not found');
    // This installment shows its new day and amount now; with
    // shiftFollowing, the next ones move when the server answers.
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    if (input.dueDate) set.dueDate = dayIso(input.dueDate);
    if (input.amount !== undefined && input.amount !== null) set.expectedAmount = num(input.amount);
    if (virtual) draft.put('RecurringOccurrence', occurrence.id, { ...occurrence, ...set });
    else draft.patch('RecurringOccurrence', occurrence.id, set);
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'RecurringOccurrence',
      kind: 'updateCardInstallment',
      entityId: occurrence.id,
      args: { ...occurrenceKey(occurrence), input },
      base: virtual ? null : await ctx.store.getBase('RecurringOccurrence', occurrence.id),
      effects: draft.effects,
      label: opLabel('installmentEdited', { name: String(expense.name) }, Boolean(input.shiftFollowing)),
      dependsOn: needs(occurrence.id, expense.id),
    });
    return showDebt(readerOf(ctx), ctx, String(expense.debtId));
  },

  async updateChargeInstallment(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const row = await draft.get('DebtChargeInstallment', String(input.id));
    const charge = row ? await draft.get('DebtCharge', String(row.chargeId)) : null;
    if (!row || !charge) throw new LocalNotFoundError('Installment not found');
    const ledger = await requireDebt(draft, ctx, String(charge.debtId));
    // A personal loan's debts have their own dates: the server moves them.
    if (ledger.row.loanType === 'personal') throw new Error('OFFLINE_UNSUPPORTED');
    if (!ledger.expense) throw new LocalRuleError('The loan has no schedule');
    const rule = ruleOf(ledger.expense);
    const rows = storedSchedule(ledger.schedules.get(charge.id)).flatMap((r) => (r.dueDate ? [{ ...r, dueDate: r.dueDate }] : []));
    const current = rows.find((r) => r.id === row.id);
    if (!current) throw new Error('OFFLINE_UNSUPPORTED');
    const paid = await paidDueDates(draft, ledger.expense.id);
    if (isInstallmentPaid(current, num(charge.installmentsPaid), paid)) throw new LocalRuleError('A paid installment cannot change');
    const dueDate = input.dueDate ? toDateOnly(new Date(String(input.dueDate))) : current.dueDate;
    const shift = Boolean(input.shiftFollowing);
    if (dueDate.getTime() !== current.dueDate.getTime()) {
      if (dueDatesBetween(rule, dueDate, dueDate).length !== 1) throw new LocalRuleError("The date is not one of the loan's due dates");
      if (!installmentDateFits(rows, current.number, dueDate, shift)) {
        throw new LocalRuleError('The date must fall between the previous and the next installment');
      }
      if (paid.has(dueDate.getTime())) throw new LocalRuleError('That due date is already paid');
    }
    const amount = input.amount === undefined || input.amount === null ? num(current.amount) : num(input.amount);
    const earliest = new Date(Math.min(current.dueDate.getTime(), dueDate.getTime()));
    const dates = shift ? dueDatesAfter(rule, addDays(earliest, -1), 600) : [];
    const changed = moveInstallment(rows, current.number, dueDate, amount, shift, dates).filter(
      (next) => next.number === current.number || !paid.has(next.dueDate.getTime()),
    );
    await writeInstallments(draft, ctx, charge.id, changed, [], ctx.now.toISOString());
    await repriceLoanPayments(draft, ledger.expense);
    await record(ctx, draft, {
      entity: 'DebtChargeInstallment',
      kind: 'update',
      entityId: row.id,
      args: { input },
      label: opLabel('chargeInstallmentEdited', { name: String(charge.description ?? ledger.row.name), number: current.number }, shift),
      dependsOn: [row.id, charge.id],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, ledger.row.id);
  },

  async settleChargeInstallments(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const chargeId = String(input.chargeId);
    const charge = await draft.get('DebtCharge', chargeId);
    if (!charge) throw new LocalNotFoundError('Charge not found');
    const ledger = await requireDebt(draft, ctx, String(charge.debtId));
    const rows: InstallmentRow[] = storedSchedule(ledger.schedules.get(chargeId));
    if (rows.length === 0) throw new LocalRuleError('The purchase has no installments');
    if (ledger.row.loanType === 'personal') throw new Error('OFFLINE_UNSUPPORTED');
    if (input.mode === 'total') {
      const sum = installmentsTotal(rows);
      if (sum + CENT / 2 < num(charge.principal)) throw new LocalRuleError('The installments add up to less than the purchase');
      const owedBefore = balanceOfLedger(ledger);
      if (owedBefore - num(charge.totalToRepay) + sum < -CENT / 2) throw overpayment(0, owedBefore);
      draft.patch('DebtCharge', chargeId, {
        totalToRepay: sum,
        interestMode: 'total_amount',
        interestRateAnnual: null,
        includesVat: false,
        updatedAt: ctx.now.toISOString(),
      });
    } else {
      const paid = ledger.expense ? await paidDueDates(draft, ledger.expense.id) : new Set<number>();
      const changed = spreadDifference(rows, num(charge.totalToRepay), (r) => isInstallmentPaid(r, num(charge.installmentsPaid), paid));
      if (!changed) throw new LocalRuleError('No open installment can take the difference');
      await writeInstallments(draft, ctx, chargeId, changed, [], ctx.now.toISOString());
    }
    if (ledger.expense) await repriceLoanPayments(draft, ledger.expense);
    await syncDebtStatus(draft, ledger.row.id);
    await record(ctx, draft, {
      entity: 'DebtCharge',
      kind: 'settle',
      entityId: chargeId,
      args: { input: { mode: input.mode } },
      label: opLabel('chargeSettled', { name: String(charge.description ?? ledger.row.name) }),
      dependsOn: [chargeId],
      versioned: true,
    });
    return showDebt(readerOf(ctx), ctx, ledger.row.id);
  },

  async deleteDebt(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const ledger = await requireDebt(draft, ctx, id);
    if (ledger.payments.some((p) => p.transactionId)) throw new LocalRuleError('Cannot delete debt with existing payments');
    // The money it put into accounts and its payment schedule go too.
    const deposits = [ledger.row.disbursementTransactionId, ...ledger.charges.map((c) => c.transactionId)].filter(
      (t): t is string => typeof t === 'string' && t.length > 0,
    );
    for (const charge of ledger.charges) {
      for (const row of ledger.schedules.get(charge.id) ?? []) draft.delete('DebtChargeInstallment', row.id);
      draft.delete('DebtCharge', charge.id);
    }
    for (const transactionId of deposits) await deleteDeposit(draft, transactionId);
    if (ledger.expense) {
      for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: ledger.expense.id })) {
        for (const a of await draft.list('DebtPaymentAllocation', { occurrenceId: o.id })) draft.delete('DebtPaymentAllocation', a.id);
        draft.delete('RecurringOccurrence', o.id);
      }
      draft.delete('RecurringExpense', ledger.expense.id);
    }
    for (const p of ledger.payments) {
      for (const a of await draft.list('DebtPaymentAllocation', { paymentId: p.id })) draft.delete('DebtPaymentAllocation', a.id);
      draft.delete('DebtPayment', p.id);
    }
    draft.delete('Debt', id);
    await record(ctx, draft, {
      entity: 'Debt',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('debtDeleted', { name: String(ledger.row.name) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },
};
