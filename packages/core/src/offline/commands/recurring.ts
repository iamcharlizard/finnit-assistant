/**
 * Recurring payments changed on the device: the rows change at once (as
 * the API's RecurringExpensesService leaves them) and the change waits in
 * the outbox. Scheduled payments the server hasn't generated are virtual
 * (see resolvers/recurring); paying one creates it here and the server
 * finds its own by the natural key (expense + schedule date).
 */
import { opLabel } from '../labels';
import { debtStatusOf } from '@finnit/rules/debt-ledger';
import type { RecurringFrequency } from '@finnit/rules/enums';
import { nextDueDate, toDateOnly } from '@finnit/rules/schedule';

import { Draft, readerOf, type Reader, type Row } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { apiToday, dateOf, debtLedger, ledgerInput, LocalNotFoundError } from '../resolvers/debts';
import { categoryIndex, num } from '../resolvers/finance';
import { LocalRuleError, mapExpense, mapOccurrence, occurrenceById, occurrenceKey, ruleOf } from '../resolvers/recurring';
import type { RowData } from '../types';

type Input = Record<string, unknown>;

export const LOAN_PAYMENTS_CATEGORY_KEY = 'categories.debts.loan_payments';
export const INSTALLMENT_PAYMENTS_CATEGORY_KEY = 'categories.debts.installment_payments';

export const clockOf = (ctx: LocalContext) => ({ now: () => ctx.now, uuid: ctx.uuid });

/** Pending creates this change needs (an account made offline, say). */
export const needs = (...ids: unknown[]) => ids.filter((id): id is string => typeof id === 'string' && id.length > 0);

/** The catalog category with that key (Loans & Debts' children). */
export async function catalogCategoryId(ctx: LocalContext, key: string): Promise<string | null> {
  const index = await categoryIndex(ctx);
  for (const node of index.values()) if (node.userId === null && node.key === key) return node.id;
  return null;
}

const dayIso = (value: unknown) => toDateOnly(new Date(String(value))).toISOString();

function validateRule(rule: {
  amount: number;
  interval: number;
  startDate: string;
  endDate: string | null;
  kind: unknown;
  installmentsTotal: number | null;
  installmentsPaid: number;
}) {
  if (!(rule.amount > 0)) throw new LocalRuleError('Amount must be greater than zero');
  if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 12) {
    throw new LocalRuleError('Interval must be an integer between 1 and 12');
  }
  if (rule.endDate && rule.endDate < rule.startDate) throw new LocalRuleError('End date must be on or after the start date');
  if (rule.kind === 'installment') {
    if (!rule.installmentsTotal || rule.installmentsTotal < 1) {
      throw new LocalRuleError('Installment expenses need the total number of installments');
    }
    if (rule.installmentsPaid > rule.installmentsTotal) {
      throw new LocalRuleError('Paid installments cannot exceed the total installments');
    }
  }
}

async function validateReferences(ctx: LocalContext, reader: Reader, refs: Input, expenseId?: string) {
  if (refs.accountId) {
    const account = await reader.get('Account', String(refs.accountId));
    if (!account || account.userId !== ctx.userId) throw new LocalNotFoundError('Account not found');
  }
  if (refs.categoryId && !(await categoryIndex(ctx)).has(String(refs.categoryId))) {
    throw new LocalNotFoundError('Category not found');
  }
  if (refs.debtId) {
    const debt = await reader.get('Debt', String(refs.debtId));
    if (!debt || debt.userId !== ctx.userId) throw new LocalNotFoundError('Debt not found');
    const [other] = await reader.list('RecurringExpense', { debtId: debt.id });
    if (other && other.id !== expenseId) {
      throw new LocalRuleError('This debt is already paid by another recurring expense', 'CONFLICT');
    }
  }
}

async function assertFreeName(ctx: LocalContext, reader: Reader, name: string, expenseId?: string) {
  const taken = (await reader.list('RecurringExpense', { userId: ctx.userId })).some(
    (e) => e.id !== expenseId && String(e.name) === name,
  );
  if (taken) throw new LocalRuleError('A recurring expense with this name already exists', 'CONFLICT');
}

const normalizePattern = (pattern: unknown) => {
  const value = typeof pattern === 'string' ? pattern.trim().toUpperCase() : '';
  return value || null;
};

/** MSI plans and fixed-term loans count paid installments. */
const countsInstallments = (expense: Row) =>
  expense.kind === 'installment' || (expense.kind === 'loan' && expense.installmentsTotal !== null && expense.installmentsTotal !== undefined);

/**
 * The API's syncDebtStatus: paid off when nothing is owed (its schedule
 * stops), active again when it owes money.
 */
export async function syncDebtStatus(draft: Draft, debtId: string) {
  const debt = await draft.get('Debt', debtId);
  if (!debt) return;
  const ledger = await debtLedger(draft, debt);
  const status = debtStatusOf(ledgerInput(ledger));
  if (status !== debt.status) draft.patch('Debt', debtId, { status });
  const expense = ledger.expense;
  if (!expense) return;
  if (status === 'paid_off' && expense.active) {
    draft.patch('RecurringExpense', expense.id, { active: false, nextDueDate: null });
    for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id, status: 'upcoming' })) {
      draft.delete('RecurringOccurrence', o.id);
    }
  } else if (status === 'active' && !expense.active) {
    draft.patch('RecurringExpense', expense.id, { active: true });
  }
}

/** The occurrence row with these fields changed (created when it is virtual). */
function writeOccurrence(draft: Draft, occurrence: Row, virtual: boolean, set: RowData) {
  if (virtual) draft.put('RecurringOccurrence', occurrence.id, { ...occurrence, ...set });
  else draft.patch('RecurringOccurrence', occurrence.id, set);
}

/**
 * The API's applyPayment: the occurrence is paid; a loan's gets its debt
 * payment (unless that movement already pays it); installments are
 * counted and the last one ends the plan; the debt's status follows.
 */
export async function applyPayment(
  ctx: LocalContext,
  draft: Draft,
  occurrence: Row,
  expense: Row,
  virtual: boolean,
  transactionId: string | null,
  matchedBy = 'manual',
) {
  const now = ctx.now.toISOString();
  writeOccurrence(draft, occurrence, virtual, { status: 'paid', paidAt: now, matchedBy, transactionId, updatedAt: now });

  if (expense.debtId && transactionId) {
    const [existing] = await draft.list('DebtPayment', { transactionId });
    const transaction = await draft.get('Transaction', transactionId);
    if (!existing && transaction) {
      const category = transaction.categoryId ? (await categoryIndex(ctx)).get(String(transaction.categoryId)) : undefined;
      if (expense.categoryId && (!category || category.key === 'categories.uncategorized')) {
        draft.patch('Transaction', transactionId, { categoryId: expense.categoryId });
      }
      const id = ctx.uuid();
      draft.put('DebtPayment', id, {
        id,
        debtId: expense.debtId,
        transactionId,
        isHistorical: false,
        amount: num(transaction.amount),
        date: transaction.txnDate,
        chargeId: null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      });
    }
  }

  if (countsInstallments(expense)) {
    const current = (await draft.get('RecurringExpense', expense.id)) ?? expense;
    const installmentsPaid = num(current.installmentsPaid) + 1;
    const total = current.installmentsTotal === null || current.installmentsTotal === undefined ? null : num(current.installmentsTotal);
    const finished = total !== null && installmentsPaid >= total;
    draft.patch('RecurringExpense', expense.id, finished ? { active: false } : undefined, { installmentsPaid: 1 });
    if (finished) {
      for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: expense.id, status: 'upcoming' })) {
        if (String(o.dueDate) > String(occurrence.dueDate)) draft.delete('RecurringOccurrence', o.id);
      }
    }
  }
  if (expense.debtId) await syncDebtStatus(draft, String(expense.debtId));
}

/** nextDueDate = the earliest open payment from today on, if there is one. */
export async function refreshNextDueDate(ctx: LocalContext, draft: Draft, expenseId: string) {
  const today = apiToday(ctx).toISOString();
  const [next] = (await draft.list('RecurringOccurrence', { recurringExpenseId: expenseId, status: 'upcoming' }))
    .filter((o) => String(o.dueDate) >= today)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  if (next) draft.patch('RecurringExpense', expenseId, { nextDueDate: next.dueDate });
}

async function occurrenceChange(
  ctx: LocalContext,
  kind: 'pay' | 'skip' | 'reopen',
  occurrenceId: string,
  build: (draft: Draft, found: Awaited<ReturnType<typeof occurrenceById>>) => Promise<void>,
  extraArgs: Input = {},
) {
  const draft = new Draft(ctx);
  const found = await occurrenceById(draft, ctx, occurrenceId);
  await build(draft, found);
  const { occurrence, expense } = found;
  await recordChange(ctx.store, clockOf(ctx), {
    entity: 'RecurringOccurrence',
    kind,
    entityId: occurrence.id,
    args: { ...occurrenceKey(occurrence), ...extraArgs },
    base: found.virtual ? null : await ctx.store.getBase('RecurringOccurrence', occurrence.id),
    effects: draft.effects,
    label: opLabel(({ pay: 'occurrencePaid', skip: 'occurrenceSkipped', reopen: 'occurrenceReopened' } as const)[kind], { name: String(expense.name), day: String(occurrence.dueDate).slice(0, 10) }),
    dependsOn: needs(occurrence.id, expense.id, extraArgs.transactionId),
  });
  return mapOccurrence((await readerOf(ctx).get('RecurringOccurrence', occurrence.id))!);
}

/**
 * "Coincidencia por confirmar": yes (the payment is paid with the bank's
 * charge; one paid by hand only takes it) or no. Answering one closes the
 * other questions about the same payment or charge.
 */
async function answerMatch(ctx: LocalContext, id: string, accept: boolean) {
  const draft = new Draft(ctx);
  const match = await draft.get('RecurringMatchSuggestion', id);
  if (!match || match.userId !== ctx.userId) throw new LocalNotFoundError('Match suggestion not found');
  if (match.status !== 'pending') throw new LocalRuleError('This match was already answered', 'CONFLICT');
  const transactionId = String(match.transactionId);
  const found = await occurrenceById(draft, ctx, String(match.occurrenceId));
  const { occurrence, expense, virtual } = found;
  const now = ctx.now.toISOString();
  if (accept) {
    const [taken] = await draft.list('RecurringOccurrence', { transactionId });
    if (taken && taken.id !== occurrence.id) throw new LocalRuleError('This transaction already pays another recurring expense', 'CONFLICT');
    if (occurrence.status === 'paid') {
      if (occurrence.transactionId) throw new LocalRuleError('This payment is already marked as paid', 'CONFLICT');
      writeOccurrence(draft, occurrence, virtual, { transactionId, matchedBy: 'bank', updatedAt: now });
    } else {
      await applyPayment(ctx, draft, occurrence, expense, virtual, transactionId);
      draft.patch('RecurringOccurrence', occurrence.id, { matchedBy: 'bank' });
    }
    for (const other of await draft.list('RecurringMatchSuggestion', { userId: ctx.userId, status: 'pending' })) {
      if (other.id !== id && (other.occurrenceId === occurrence.id || other.transactionId === transactionId)) {
        draft.patch('RecurringMatchSuggestion', other.id, { status: 'dismissed', updatedAt: now });
      }
    }
  }
  draft.patch('RecurringMatchSuggestion', id, { status: accept ? 'accepted' : 'dismissed', updatedAt: now });
  await recordChange(ctx.store, clockOf(ctx), {
    entity: 'RecurringMatchSuggestion',
    kind: accept ? 'accept' : 'dismiss',
    entityId: id,
    args: null,
    base: await ctx.store.getBase('RecurringMatchSuggestion', id),
    effects: draft.effects,
    label: opLabel(accept ? 'recurringMatchAccepted' : 'recurringMatchDismissed', { name: String(expense.name) }),
    dependsOn: needs(id, occurrence.id, transactionId),
  });
  return true;
}

/** The API's original price rule: both or neither (null clears it), the code in capitals. */
function originalPrice(input: Input, current?: Row): RowData {
  if (input.originalAmount === undefined && input.originalCurrency === undefined) return {};
  const amount = input.originalAmount !== undefined ? input.originalAmount : (current?.originalAmount ?? null);
  const currency = input.originalCurrency !== undefined ? input.originalCurrency : (current?.originalCurrency ?? null);
  const noCurrency = currency === null || String(currency).trim() === '';
  if ((amount === null) !== noCurrency) throw new LocalRuleError('The original price needs both its amount and its currency');
  if (amount === null) return { originalAmount: null, originalCurrency: null };
  return { originalAmount: num(amount), originalCurrency: String(currency).trim().toUpperCase() };
}

export const recurringCommands: Record<string, RootResolver> = {
  async createRecurringExpense(args, ctx) {
    const input = args.input as Input;
    const reader = readerOf(ctx);
    const startDate = dayIso(input.startDate);
    const endDate = input.endDate ? dayIso(input.endDate) : null;
    const interval = input.interval === undefined || input.interval === null ? 1 : num(input.interval);
    const installmentsTotal = input.installmentsTotal === undefined || input.installmentsTotal === null ? null : num(input.installmentsTotal);
    const installmentsPaid = num(input.installmentsPaid ?? 0);
    validateRule({ amount: num(input.amount), interval, startDate, endDate, kind: input.kind, installmentsTotal, installmentsPaid });
    await validateReferences(ctx, reader, input);
    const name = String(input.name ?? '').trim();
    await assertFreeName(ctx, reader, name);
    const categoryId =
      (input.categoryId as string | undefined) ??
      (input.kind === 'installment'
        ? await catalogCategoryId(ctx, INSTALLMENT_PAYMENTS_CATEGORY_KEY)
        : input.kind === 'loan'
          ? await catalogCategoryId(ctx, LOAN_PAYMENTS_CATEGORY_KEY)
          : null);
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    const row: Row = {
      id,
      userId: ctx.userId,
      name,
      kind: input.kind,
      trackingMode: input.trackingMode,
      frequency: input.frequency,
      interval,
      startDate,
      endDate,
      amount: num(input.amount),
      isVariableAmount: Boolean(input.isVariableAmount),
      currency: String(input.currency ?? 'MXN').toUpperCase(),
      originalAmount: null,
      originalCurrency: null,
      ...originalPrice(input),
      accountId: (input.accountId as string | undefined) ?? null,
      categoryId,
      debtId: (input.debtId as string | undefined) ?? null,
      merchantPattern: normalizePattern(input.merchantPattern),
      installmentsTotal,
      installmentsPaid,
      active: true,
      notes: (input.notes as string | undefined) ?? null,
      essentialLevel: null,
      essentialReason: null,
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
    const next = nextDueDate(ruleOf(row), apiToday(ctx));
    row.nextDueDate = next ? next.toISOString() : null;
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'RecurringExpense',
      kind: 'create',
      entityId: id,
      args: { input },
      effects: [{ kind: 'put', entity: 'RecurringExpense', id, data: row }],
      label: opLabel('newRecurring', { name }),
      dependsOn: needs(input.accountId, input.categoryId, input.debtId),
    });
    return mapExpense(row);
  },

  async updateRecurringExpense(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const current = await draft.get('RecurringExpense', id);
    if (!current || current.userId !== ctx.userId) throw new LocalNotFoundError('Recurring expense not found');
    const startDate = input.startDate ? dayIso(input.startDate) : String(current.startDate);
    const endDate = input.endDate !== undefined ? (input.endDate ? dayIso(input.endDate) : null) : ((current.endDate as string | null) ?? null);
    const frequency = (input.frequency ?? current.frequency) as RecurringFrequency;
    const interval = input.interval === undefined || input.interval === null ? num(current.interval) || 1 : num(input.interval);
    const kind = input.kind ?? current.kind;
    validateRule({
      amount: input.amount === undefined || input.amount === null ? num(current.amount) : num(input.amount),
      interval,
      startDate,
      endDate,
      kind,
      installmentsTotal:
        input.installmentsTotal !== undefined && input.installmentsTotal !== null
          ? num(input.installmentsTotal)
          : current.installmentsTotal === null || current.installmentsTotal === undefined
            ? null
            : num(current.installmentsTotal),
      installmentsPaid: input.installmentsPaid !== undefined && input.installmentsPaid !== null ? num(input.installmentsPaid) : num(current.installmentsPaid),
    });
    await validateReferences(ctx, draft, input, id);
    if (typeof input.name === 'string') await assertFreeName(ctx, draft, input.name.trim(), id);

    const scheduleChanged =
      input.frequency !== undefined ||
      input.interval !== undefined ||
      input.startDate !== undefined ||
      input.endDate !== undefined ||
      (input.trackingMode !== undefined && input.trackingMode !== current.trackingMode);
    if (scheduleChanged) {
      // Unpaid payments follow the old schedule: they go, and the new
      // schedule's dates show (virtual until the server generates them).
      for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: id, status: 'upcoming' })) {
        draft.delete('RecurringOccurrence', o.id);
      }
    }
    const set: RowData = { updatedAt: ctx.now.toISOString(), startDate, endDate };
    for (const field of [
      'kind',
      'trackingMode',
      'frequency',
      'interval',
      'amount',
      'isVariableAmount',
      'accountId',
      'categoryId',
      'debtId',
      'installmentsTotal',
      'installmentsPaid',
      'active',
      'notes',
    ] as const) {
      if (input[field] !== undefined) set[field] = input[field];
    }
    if (typeof input.name === 'string') set.name = input.name.trim();
    if (input.merchantPattern !== undefined) set.merchantPattern = normalizePattern(input.merchantPattern);
    Object.assign(set, originalPrice(input, current));
    const next = nextDueDate({ frequency, interval, startDate: dateOf(startDate)!, endDate: dateOf(endDate) }, apiToday(ctx));
    set.nextDueDate = next ? next.toISOString() : null;
    draft.patch('RecurringExpense', id, set);
    // Pending payments keep the amount expected when they were generated.
    if (input.amount !== undefined && input.amount !== null) {
      const today = apiToday(ctx).toISOString();
      for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: id, status: 'upcoming' })) {
        if (String(o.dueDate) >= today) draft.patch('RecurringOccurrence', o.id, { expectedAmount: num(input.amount) });
      }
    }
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'RecurringExpense',
      kind: 'update',
      entityId: id,
      args: { input },
      base: await ctx.store.getBase('RecurringExpense', id),
      effects: draft.effects,
      label:
        input.active === false
          ? opLabel('recurringPaused', { name: String(current.name) })
          : input.active === true
            ? opLabel('recurringResumed', { name: String(current.name) })
            : opLabel('recurringEdited', { name: String(set.name ?? current.name) }),
      dependsOn: needs(id, input.accountId, input.categoryId, input.debtId),
    });
    return mapExpense((await readerOf(ctx).get('RecurringExpense', id))!);
  },

  async deleteRecurringExpense(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const current = await draft.get('RecurringExpense', id);
    if (!current || current.userId !== ctx.userId) throw new LocalNotFoundError('Recurring expense not found');
    // Its scheduled payments go with it; their movements stay.
    for (const o of await draft.list('RecurringOccurrence', { recurringExpenseId: id })) {
      for (const a of await draft.list('DebtPaymentAllocation', { occurrenceId: o.id })) draft.delete('DebtPaymentAllocation', a.id);
      draft.delete('RecurringOccurrence', o.id);
    }
    draft.delete('RecurringExpense', id);
    await recordChange(ctx.store, clockOf(ctx), {
      entity: 'RecurringExpense',
      kind: 'delete',
      entityId: id,
      args: null,
      base: await ctx.store.getBase('RecurringExpense', id),
      effects: draft.effects,
      label: opLabel('recurringDeleted', { name: String(current.name) }),
      dependsOn: needs(id),
    });
    return true;
  },

  async markRecurringPaymentPaid(args, ctx) {
    const transactionId = (args.transactionId as string | undefined) ?? null;
    return occurrenceChange(
      ctx,
      'pay',
      String(args.occurrenceId),
      async (draft, { occurrence, expense, virtual }) => {
        // Paid by hand earlier: it only takes the movement it was paid with.
        const attach = occurrence.status === 'paid' && !occurrence.transactionId && !expense.debtId && Boolean(transactionId);
        if (occurrence.status === 'paid' && !attach) throw new LocalRuleError('This payment is already marked as paid', 'CONFLICT');
        if (expense.debtId && !transactionId) throw new LocalRuleError('A loan payment needs the movement it was paid with');
        if (transactionId) {
          const transaction = await draft.get('Transaction', transactionId);
          if (!transaction || transaction.userId !== ctx.userId) throw new LocalNotFoundError('Transaction not found');
          const [taken] = await draft.list('RecurringOccurrence', { transactionId });
          if (taken) throw new LocalRuleError('This transaction already pays another recurring expense', 'CONFLICT');
        }
        if (attach) {
          writeOccurrence(draft, occurrence, virtual, { transactionId, matchedBy: 'manual', updatedAt: ctx.now.toISOString() });
          return;
        }
        await applyPayment(ctx, draft, occurrence, expense, virtual, transactionId);
      },
      transactionId ? { transactionId } : {},
    );
  },

  async acceptRecurringMatch(args, ctx) {
    return answerMatch(ctx, String(args.id), true);
  },

  async dismissRecurringMatch(args, ctx) {
    return answerMatch(ctx, String(args.id), false);
  },

  async skipRecurringPayment(args, ctx) {
    return occurrenceChange(ctx, 'skip', String(args.occurrenceId), async (draft, { occurrence, virtual }) => {
      if (occurrence.status === 'paid') throw new LocalRuleError('Reopen the payment before skipping it', 'CONFLICT');
      writeOccurrence(draft, occurrence, virtual, { status: 'skipped', updatedAt: ctx.now.toISOString() });
    });
  },

  async reopenRecurringPayment(args, ctx) {
    return occurrenceChange(ctx, 'reopen', String(args.occurrenceId), async (draft, { occurrence, expense, virtual }) => {
      // A personal loan's money on it moves to another payment (reopenLenderPayment).
      if (expense.debtId && (occurrence.status === 'paid' || num(occurrence.paidAmount ?? 0) > 0)) {
        const debt = await draft.get('Debt', String(expense.debtId));
        if (debt?.loanType === 'personal') {
          throw new LocalRuleError(
            'Reopen this personal loan payment with reopenLenderPayment: its money moves to another payment',
            'LENDER_REOPEN_REQUIRED',
          );
        }
      }
      if (occurrence.status === 'paid' && expense.debtId && occurrence.transactionId) {
        for (const p of await draft.list('DebtPayment', { debtId: expense.debtId, transactionId: occurrence.transactionId })) {
          draft.delete('DebtPayment', p.id);
        }
      }
      if (occurrence.status === 'paid' && countsInstallments(expense) && num(expense.installmentsPaid) > 0) {
        draft.patch('RecurringExpense', expense.id, { active: true }, { installmentsPaid: -1 });
      }
      // What split payments put here stays paid to the loan (it only
      // lowers the balance now, like a free payment).
      for (const a of await draft.list('DebtPaymentAllocation', { occurrenceId: occurrence.id })) draft.delete('DebtPaymentAllocation', a.id);
      writeOccurrence(draft, occurrence, virtual, {
        status: 'upcoming',
        paidAt: null,
        matchedBy: null,
        transactionId: null,
        paidAmount: 0,
        updatedAt: ctx.now.toISOString(),
      });
      if (expense.debtId) await syncDebtStatus(draft, String(expense.debtId));
    });
  },
};
