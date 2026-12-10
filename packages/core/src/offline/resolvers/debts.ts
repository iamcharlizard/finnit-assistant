/**
 * Debts answered on the device like the API answers them: the same rules
 * (`@finnit/rules`: balance, schedule, charts) over the rows the device
 * keeps, so online and offline figures come from the same code.
 */
import { debtInsights, INCOME_MONTHS, lastMonths } from '@finnit/rules/debt-insights';
import { balanceOf, monthlyPaymentOf, totalOwedOf } from '@finnit/rules/debt-ledger';
import { OccurrenceStatus, type RecurringFrequency } from '@finnit/rules/enums';
import { loanSchedule, type LoanScheduleRow, type ScheduleDebt } from '@finnit/rules/loan-schedule';
import { toDateOnly } from '@finnit/rules/schedule';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import { categoryIndex, connection, countsInTotals, movedPurchaseIds, num } from './finance';

/** The API's NotFoundError, as a local error. */
export class LocalNotFoundError extends Error {
  readonly code = 'NOT_FOUND';
}

export const dateOf = (value: unknown): Date | null => (value ? new Date(String(value)) : null);
export const isoOf = (value: Date | null | undefined): string | null => (value ? value.toISOString() : null);
const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
const cents = (n: number) => Math.round(n * 100) / 100;

/** "Today" as the API takes it (the UTC day), for the same schedules. */
export const apiToday = (ctx: Pick<LocalContext, 'now'>) => toDateOnly(ctx.now);

const newestFirst = (field: string) => (a: Row, b: Row) =>
  String(b[field]).localeCompare(String(a[field])) || b.id.localeCompare(a.id);

/** A debt with the rows the API loads with it (DEBT_INCLUDE). */
export interface DebtLedger {
  row: Row;
  payments: Row[];
  charges: Row[];
  expense: Row | null;
  /** Each charge's stored installments, in order (none: worked out from its terms). */
  schedules: Map<string, Row[]>;
}

/** A charge's stored installments as the rules take them (dates as Dates). */
export function storedSchedule(rows: Row[] | undefined) {
  return (rows ?? []).map((r) => ({ id: r.id, number: num(r.number), dueDate: dateOf(r.dueDate), amount: num(r.amount) }));
}

export async function debtLedger(reader: Reader, row: Row): Promise<DebtLedger> {
  const [payments, charges, expenses] = await Promise.all([
    reader.list('DebtPayment', { debtId: row.id }),
    reader.list('DebtCharge', { debtId: row.id }),
    reader.list('RecurringExpense', { debtId: row.id }),
  ]);
  const schedules = new Map(
    await Promise.all(
      charges.map(
        async (c) =>
          [c.id, (await reader.list('DebtChargeInstallment', { chargeId: c.id })).sort((a, b) => num(a.number) - num(b.number))] as const,
      ),
    ),
  );
  return {
    row,
    payments: payments.sort(newestFirst('date')),
    charges: charges.sort(newestFirst('date')),
    expense: expenses[0] ?? null,
    schedules,
  };
}

export async function requireDebt(reader: Reader, ctx: LocalContext, id: string): Promise<DebtLedger> {
  const row = await reader.get('Debt', id);
  if (!row || row.userId !== ctx.userId) throw new LocalNotFoundError('Debt not found');
  return debtLedger(reader, row);
}

/** The ledger as the rules take it (dates as Dates). */
export function ledgerInput(ledger: DebtLedger) {
  const { row } = ledger;
  return {
    principal: num(row.principal),
    totalToRepay: row.totalToRepay === null || row.totalToRepay === undefined ? null : num(row.totalToRepay),
    charges: ledger.charges.map((c) => ({ totalToRepay: num(c.totalToRepay) })),
    payments: ledger.payments.map((p) => ({ amount: num(p.amount) })),
  };
}

export const balanceOfLedger = (ledger: DebtLedger) => balanceOf(ledgerInput(ledger));

/** The debt, its rows and its schedule's occurrences, as `loanSchedule` takes them. */
export async function scheduleDebt(reader: Reader, ledger: DebtLedger): Promise<ScheduleDebt> {
  const { row, expense } = ledger;
  const occurrences = expense ? await reader.list('RecurringOccurrence', { recurringExpenseId: expense.id }) : [];
  const nullableNum = (v: unknown) => (v === null || v === undefined ? null : num(v));
  return {
    ...ledgerInput(ledger),
    description: str(row.description),
    startDate: dateOf(row.startDate),
    installmentsTotal: row.installmentsTotal === null || row.installmentsTotal === undefined ? null : num(row.installmentsTotal),
    loanType: str(row.loanType),
    installmentAmount: nullableNum(row.installmentAmount),
    interestMode: str(row.interestMode),
    interestRateAnnual: nullableNum(row.interestRateAnnual),
    paymentFrequency: (str(row.paymentFrequency) as RecurringFrequency | null) ?? null,
    includesVat: Boolean(row.includesVat),
    periodicFee: nullableNum(row.periodicFee),
    payments: ledger.payments.map((p) => ({
      amount: num(p.amount),
      date: dateOf(p.date)!,
      isHistorical: Boolean(p.isHistorical),
      chargeId: str(p.chargeId),
    })),
    charges: ledger.charges.map((c) => ({
      id: c.id,
      date: dateOf(c.date)!,
      description: str(c.description),
      totalToRepay: num(c.totalToRepay),
      installments: c.installments === null || c.installments === undefined ? null : num(c.installments),
      installmentsPaid: num(c.installmentsPaid),
      firstPaymentDate: dateOf(c.firstPaymentDate),
      principal: num(c.principal),
      interestMode: str(c.interestMode),
      interestRateAnnual: nullableNum(c.interestRateAnnual),
      includesVat: Boolean(c.includesVat),
      schedule: storedSchedule(ledger.schedules.get(c.id)),
    })),
    recurringExpense: expense
      ? {
          frequency: String(expense.frequency) as RecurringFrequency,
          interval: num(expense.interval) || 1,
          startDate: dateOf(expense.startDate)!,
          endDate: dateOf(expense.endDate),
          active: Boolean(expense.active),
          amount: num(expense.amount),
          occurrences: occurrences.map((o) => ({
            id: o.id,
            dueDate: dateOf(o.dueDate)!,
            originalDueDate: dateOf(o.originalDueDate),
            expectedAmount: num(o.expectedAmount),
            paidAmount: num(o.paidAmount),
            status: String(o.status) as OccurrenceStatus,
            transactionId: str(o.transactionId),
          })),
        }
      : null,
  };
}

const optionalNum = (v: unknown) => (v === null || v === undefined ? null : num(v));

/** The API's mapDebt (with payments and charges, as the detail asks). */
export function mapDebt(ledger: DebtLedger, transactions: Map<string, Row>) {
  const { row, expense } = ledger;
  const payments = ledger.payments.map((p) => ({
    id: p.id,
    debtId: row.id,
    transactionId: str(p.transactionId),
    isHistorical: Boolean(p.isHistorical),
    amount: num(p.amount),
    date: p.date,
  }));
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const historicalPaid = payments.filter((p) => p.isHistorical).reduce((sum, p) => sum + p.amount, 0);
  const monthly = monthlyPaymentOf({
    minPaymentAmount: optionalNum(row.minPaymentAmount),
    installmentAmount: optionalNum(row.installmentAmount),
    paymentFrequency: (str(row.paymentFrequency) as RecurringFrequency | null) ?? null,
  });
  const ledgerRules = ledgerInput(ledger);
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    description: str(row.description),
    kind: row.kind,
    principal: num(row.principal),
    interestRateAnnual: row.interestRateAnnual ? num(row.interestRateAnnual) : null,
    minPaymentAmount: row.minPaymentAmount ? num(row.minPaymentAmount) : null,
    startDate: row.startDate ?? null,
    dueDate: row.dueDate ?? null,
    linkedAccountId: str(row.linkedAccountId),
    loanType: str(row.loanType),
    status: row.status ?? 'active',
    lenderName: str(row.lenderName),
    lenderContactId: str(row.lenderContactId),
    lendingMethod: str(row.lendingMethod),
    paymentFrequency: str(row.paymentFrequency),
    installmentsTotal: optionalNum(row.installmentsTotal),
    installmentsPaid: payments.length,
    installmentAmount: row.installmentAmount ? num(row.installmentAmount) : null,
    totalToRepay: row.totalToRepay ? num(row.totalToRepay) : null,
    interestMode: str(row.interestMode),
    includesVat: Boolean(row.includesVat),
    openingFee: row.openingFee ? num(row.openingFee) : null,
    periodicFee: row.periodicFee ? num(row.periodicFee) : null,
    destination: str(row.destination),
    purposeCategoryId: str(row.purposeCategoryId),
    disbursementTransactionId: str(row.disbursementTransactionId),
    purchaseTransactionId: str(row.purchaseTransactionId),
    reversalTransactionId: str(row.reversalTransactionId),
    cardBalanceFrom: row.cardBalanceFrom ?? null,
    depositAddsToBalance: row.depositAddsToBalance === undefined ? true : Boolean(row.depositAddsToBalance),
    recurringExpenseId: expense?.id ?? null,
    nextPaymentDate: expense?.nextDueDate ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    remainingBalance: balanceOf(ledgerRules),
    totalPaid: cents(totalPaid),
    historicalPaid: cents(historicalPaid),
    totalOwed: totalOwedOf(ledgerRules),
    monthlyPayment: monthly > 0 ? monthly : null,
    payments,
    charges: ledger.charges.map((c) => {
      const deposit = c.transactionId ? transactions.get(String(c.transactionId)) : undefined;
      return {
        id: c.id,
        debtId: row.id,
        date: c.date,
        description: str(c.description),
        principal: num(c.principal),
        totalToRepay: num(c.totalToRepay),
        installments: optionalNum(c.installments),
        installmentsPaid: num(c.installmentsPaid),
        firstPaymentDate: c.firstPaymentDate ?? null,
        interestMode: str(c.interestMode),
        interestRateAnnual: optionalNum(c.interestRateAnnual),
        includesVat: Boolean(c.includesVat),
        destination: c.destination,
        transactionId: str(c.transactionId),
        depositAccountId: deposit ? str(deposit.accountId) : null,
        depositCountsAsIncome: deposit ? deposit.type === 'income' : null,
        depositAddsToBalance: c.depositAddsToBalance === undefined ? true : Boolean(c.depositAddsToBalance),
        purposeCategoryId: str(c.purposeCategoryId),
        lendingMethod: str(c.lendingMethod),
        paymentDay: c.paymentDay === null || c.paymentDay === undefined ? null : num(c.paymentDay),
        schedule: (ledger.schedules.get(c.id) ?? []).map((r) => ({
          id: r.id,
          version: r.version ?? null,
          chargeId: c.id,
          number: num(r.number),
          dueDate: r.dueDate ?? null,
          amount: num(r.amount),
          paidAmount: num(r.paidAmount ?? 0),
          editedAt: r.editedAt ?? null,
        })),
        createdAt: c.createdAt,
      };
    }),
  };
}

/** Deposits of the debts' charges (their account and type), by id. */
async function depositsOf(reader: Reader, ledgers: DebtLedger[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const ledger of ledgers) {
    for (const charge of ledger.charges) {
      const id = str(charge.transactionId);
      if (!id || out.has(id)) continue;
      const row = await reader.get('Transaction', id);
      if (row) out.set(id, row);
    }
  }
  return out;
}

/** A debt for screens, from its id (the reader may be a draft). */
export async function showDebt(reader: Reader, ctx: LocalContext, id: string) {
  const ledger = await requireDebt(reader, ctx, id);
  return mapDebt(ledger, await depositsOf(reader, [ledger]));
}

function mapScheduleRow(item: LoanScheduleRow) {
  return {
    ...item,
    dueDate: isoOf(item.dueDate),
    originalDueDate: isoOf(item.originalDueDate),
    occurrenceId: item.occurrenceId ?? null,
    transactionId: item.transactionId ?? null,
    installments: item.installments ?? null,
    principal: item.principal ?? null,
    interest: item.interest ?? null,
    vat: item.vat ?? null,
    fee: item.fee ?? null,
  };
}

async function userDebts(reader: Reader, ctx: LocalContext): Promise<DebtLedger[]> {
  const rows = await reader.list('Debt', { userId: ctx.userId });
  return Promise.all(rows.map((row) => debtLedger(reader, row)));
}

export const debtQueries: Record<string, RootResolver> = {
  async debts(args, ctx) {
    const reader = readerOf(ctx);
    let ledgers = await userDebts(reader, ctx);
    if (args.kind) ledgers = ledgers.filter((l) => l.row.kind === args.kind);
    ledgers.sort((a, b) => newestFirst('createdAt')(a.row, b.row));
    const deposits = await depositsOf(reader, ledgers);
    return connection(
      ledgers.map((l) => mapDebt(l, deposits)),
      args,
      200,
    );
  },

  debt: (args, ctx) => showDebt(readerOf(ctx), ctx, String(args.id)),

  async loanSchedule(args, ctx) {
    const reader = readerOf(ctx);
    const ledger = await requireDebt(reader, ctx, String(args.debtId));
    return loanSchedule(await scheduleDebt(reader, ledger)).map(mapScheduleRow);
  },

  async debtInsights(args, ctx) {
    const reader = readerOf(ctx);
    const months = Math.min(Math.max(num(args.months ?? 12) || 12, 1), 36);
    const horizon = Math.min(Math.max(num(args.horizon ?? 24) || 24, 1), 120);
    const today = apiToday(ctx);
    const since = `${lastMonths(today, months)[0]}-01T00:00:00.000Z`;
    const loansOnly = Boolean(args.loansOnly);

    let ledgers = await userDebts(reader, ctx);
    if (loansOnly) ledgers = ledgers.filter((l) => l.row.kind === 'loan' && l.row.loanType !== 'card_installments');
    const accounts = new Map((await reader.list('Account', { userId: ctx.userId })).map((a) => [a.id, a]));

    const debts = await Promise.all(
      ledgers.map(async (ledger) => {
        const schedule =
          ledger.expense && balanceOfLedger(ledger) > 0
            ? loanSchedule(await scheduleDebt(reader, ledger))
                .filter((i) => i.status === OccurrenceStatus.upcoming || i.status === OccurrenceStatus.missed)
                .map((i) => ({ dueDate: i.dueDate, amount: i.amount }))
            : null;
        const { row, expense } = ledger;
        return {
          ...ledgerInput(ledger),
          id: row.id,
          name: String(row.name),
          kind: String(row.kind),
          loanType: str(row.loanType),
          interestRateAnnual: optionalNum(row.interestRateAnnual),
          installmentsTotal: optionalNum(row.installmentsTotal),
          installmentAmount: optionalNum(row.installmentAmount),
          minPaymentAmount: optionalNum(row.minPaymentAmount),
          paymentFrequency: (str(row.paymentFrequency) as RecurringFrequency | null) ?? null,
          payments: ledger.payments.map((p) => ({ amount: num(p.amount), date: dateOf(p.date)!, isHistorical: Boolean(p.isHistorical) })),
          linkedAccountName: row.linkedAccountId ? str(accounts.get(String(row.linkedAccountId))?.name) : null,
          recurringExpense: expense
            ? { nextDueDate: dateOf(expense.nextDueDate), installmentsPaid: num(expense.installmentsPaid) }
            : null,
          schedule,
        };
      }),
    );

    // Card MSI plans of before card purchases became debts.
    const installmentPlans = loansOnly
      ? []
      : (await reader.list('RecurringExpense', { userId: ctx.userId, kind: 'installment' })).filter(
          (e) => e.debtId === null || e.debtId === undefined,
        );
    const planRows = installmentPlans.filter((e) => e.installmentsTotal !== null && e.installmentsTotal !== undefined);
    planRows.sort((a, b) => String(a.nextDueDate ?? '9999').localeCompare(String(b.nextDueDate ?? '9999')));
    const msiPaid: { date: Date; amount: number }[] = [];
    for (const plan of installmentPlans) {
      for (const o of await reader.list('RecurringOccurrence', { recurringExpenseId: plan.id, status: 'paid' })) {
        if (String(o.dueDate) < since) continue;
        const txn = o.transactionId ? await reader.get('Transaction', String(o.transactionId)) : null;
        msiPaid.push({
          date: dateOf(txn?.txnDate ?? o.dueDate)!,
          amount: num(txn?.amount ?? o.expectedAmount),
        });
      }
    }

    // Income of the months before this one, counted in totals.
    const categories = await categoryIndex(ctx);
    const moved = await movedPurchaseIds(ctx);
    const incomeFrom = `${lastMonths(today, INCOME_MONTHS + 1)[0]}-01T00:00:00.000Z`;
    const incomeTo = `${today.toISOString().slice(0, 7)}-01T00:00:00.000Z`;
    const income = (await reader.list('Transaction', { userId: ctx.userId, type: 'income' }))
      .filter(
        (t) =>
          !t.isPending &&
          !t.cancelledAt &&
          String(t.txnDate) >= incomeFrom &&
          String(t.txnDate) < incomeTo &&
          countsInTotals(t, categories, moved),
      )
      .reduce((sum, t) => sum + num(t.amount), 0);

    const result = debtInsights({
      today,
      months,
      horizon,
      debts,
      plans: planRows.map((plan) => ({
        id: plan.id,
        name: String(plan.name),
        amount: num(plan.amount),
        frequency: String(plan.frequency) as RecurringFrequency,
        interval: num(plan.interval) || 1,
        active: Boolean(plan.active),
        installmentsTotal: num(plan.installmentsTotal),
        installmentsPaid: num(plan.installmentsPaid),
        nextDueDate: dateOf(plan.nextDueDate),
        accountName: plan.accountId ? str(accounts.get(String(plan.accountId))?.name) : null,
      })),
      msiPaid,
      income,
    });
    return {
      ...result,
      msi: result.msi.map((m) => ({ ...m, debtId: m.debtId ?? null, accountName: m.accountName ?? null, nextDueDate: isoOf(m.nextDueDate) })),
    };
  },
};
