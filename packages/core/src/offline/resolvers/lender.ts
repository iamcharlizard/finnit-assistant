/**
 * One payment to a person, answered on the device like the API answers it
 * (`lenderPaymentItems`): their personal loans still owed, each with its
 * open installments or scheduled payments (`lenderItemsOf` from
 * `@finnit/rules`).
 */
import {
  lenderItemsOf,
  paysByInstallments,
  type FreedMoney,
  type LenderLoanItems,
} from '@finnit/rules/lender-payment';

import { readerOf, type Reader, type Row } from '../draft';
import type { LocalContext, RootResolver } from '../local-graphql';
import {
  apiToday,
  balanceOfLedger,
  debtLedger,
  LocalNotFoundError,
  type DebtLedger,
} from './debts';
import { num } from './finance';
import { LocalRuleError, occurrenceById } from './recurring';

const cents = (n: number) => Math.round(n * 100) / 100;

/** The loans paid: the contact's personal loans still owed, or the one loan. */
export async function lenderLoans(
  reader: Reader,
  ctx: LocalContext,
  target: { contactId?: unknown; debtId?: unknown },
): Promise<DebtLedger[]> {
  const contactId = target.contactId ? String(target.contactId) : null;
  const debtId = target.debtId ? String(target.debtId) : null;
  if (Boolean(contactId) === Boolean(debtId)) {
    throw new LocalRuleError(
      'Give the lender (contactId) or the loan (debtId)',
    );
  }
  if (contactId) {
    const contact = await reader.get('Contact', contactId);
    if (!contact || contact.userId !== ctx.userId)
      throw new LocalNotFoundError('Contact not found');
    const rows = (await reader.list('Debt', { userId: ctx.userId })).filter(
      (d) =>
        d.kind === 'loan' &&
        d.loanType === 'personal' &&
        d.lenderContactId === contactId &&
        d.status === 'active',
    );
    rows.sort((a, b) =>
      String(a.startDate ?? a.createdAt).localeCompare(
        String(b.startDate ?? b.createdAt),
      ),
    );
    const ledgers = await Promise.all(
      rows.map((row) => debtLedger(reader, row)),
    );
    return ledgers.filter((l) => balanceOfLedger(l) > 0);
  }
  const row = await reader.get('Debt', debtId!);
  if (!row || row.userId !== ctx.userId)
    throw new LocalNotFoundError('Debt not found');
  if (row.loanType !== 'personal')
    throw new LocalRuleError('Only personal loans are paid to their lender');
  const ledger = await debtLedger(reader, row);
  return balanceOfLedger(ledger) > 0 ? [ledger] : [];
}

/** Their open items, as the API lists them. */
export async function lenderItems(
  reader: Reader,
  ctx: LocalContext,
  ledgers: DebtLedger[],
): Promise<LenderLoanItems[]> {
  const loans = await Promise.all(
    ledgers.map(async (ledger) => {
      const occurrences: Row[] = ledger.expense
        ? (
            await reader.list('RecurringOccurrence', {
              recurringExpenseId: ledger.expense.id,
            })
          ).filter((o) => o.status === 'upcoming' || o.status === 'missed')
        : [];
      occurrences.sort((a, b) =>
        String(a.dueDate).localeCompare(String(b.dueDate)),
      );
      return {
        id: ledger.row.id,
        name: String(ledger.row.name),
        installmentAmount:
          ledger.row.installmentAmount === null ||
          ledger.row.installmentAmount === undefined
            ? null
            : num(ledger.row.installmentAmount),
        balance: balanceOfLedger(ledger),
        charges: ledger.charges.map((c) => ({
          id: c.id,
          date: String(c.date),
          description:
            c.description === null || c.description === undefined
              ? null
              : String(c.description),
          installments:
            c.installments === null || c.installments === undefined
              ? null
              : num(c.installments),
          schedule: (ledger.schedules.get(c.id) ?? []).map((r) => ({
            id: r.id,
            number: num(r.number),
            dueDate: r.dueDate ? String(r.dueDate) : null,
            amount: num(r.amount),
            paidAmount: num(r.paidAmount ?? 0),
          })),
        })),
        occurrences: occurrences.map((o) => ({
          id: o.id,
          dueDate: String(o.dueDate),
          expectedAmount: num(o.expectedAmount),
          paidAmount: num(o.paidAmount ?? 0),
          status: String(o.status),
        })),
      };
    }),
  );
  return lenderItemsOf(loans, apiToday(ctx).toISOString().slice(0, 10));
}

/** A personal loan's item named by id (the API's `resolveItem`). */
export interface LocalLenderItem {
  debt: Row;
  target: { contactId?: string; debtId?: string };
  /** The installments (or the one scheduled payment) it stands for. */
  ids: string[];
  kind: 'installment' | 'occurrence';
  /** The scheduled payment named (a Pagos row), if any. */
  occurrence: Row | null;
  expense: Row | null;
  virtual: boolean;
}

const dayKey = (value: unknown) => (value ? String(value).slice(0, 10) : null);

/**
 * An installment (`<chargeId>#<n>`) or a scheduled payment of a personal
 * loan (a loan scheduled by its debts: that date's installments); null for
 * anything else.
 */
export async function lenderItemById(
  reader: Reader,
  ctx: LocalContext,
  itemId: string,
): Promise<LocalLenderItem | null> {
  const targetOf = (debt: Row) =>
    debt.lenderContactId
      ? { contactId: String(debt.lenderContactId) }
      : { debtId: debt.id };
  const personal = (debt: Row) =>
    debt.loanType === 'personal' &&
    paysByInstallments({
      installmentAmount:
        debt.installmentAmount === null || debt.installmentAmount === undefined
          ? null
          : num(debt.installmentAmount),
    });
  if (itemId.includes('#')) {
    const row = await reader.get('DebtChargeInstallment', itemId);
    const charge = row
      ? await reader.get('DebtCharge', String(row.chargeId))
      : null;
    const debt = charge
      ? await reader.get('Debt', String(charge.debtId))
      : null;
    if (!row || !charge || !debt || debt.userId !== ctx.userId)
      throw new LocalNotFoundError('Installment not found');
    if (!personal(debt)) return null;
    if (num(row.number) <= num(charge.installmentsPaid ?? 0))
      throw new LocalRuleError(
        'This installment was paid before registering the debt',
      );
    return {
      debt,
      target: targetOf(debt),
      ids: [row.id],
      kind: 'installment',
      occurrence: null,
      expense: null,
      virtual: false,
    };
  }
  const { occurrence, expense, virtual } = await occurrenceById(
    reader,
    ctx,
    itemId,
  );
  if (!expense.debtId) return null;
  const debt = await reader.get('Debt', String(expense.debtId));
  if (!debt || debt.loanType !== 'personal') return null;
  const base = { debt, target: targetOf(debt), occurrence, expense, virtual };
  if (!personal(debt))
    return { ...base, ids: [occurrence.id], kind: 'occurrence' };
  const day = dayKey(occurrence.originalDueDate ?? occurrence.dueDate);
  const ids: string[] = [];
  for (const charge of await reader.list('DebtCharge', { debtId: debt.id })) {
    for (const row of await reader.list('DebtChargeInstallment', {
      chargeId: charge.id,
    })) {
      if (
        dayKey(row.dueDate) === day &&
        num(row.number) > num(charge.installmentsPaid ?? 0)
      )
        ids.push(row.id);
    }
  }
  return { ...base, ids, kind: 'installment' };
}

/** The money on an item's installments or scheduled payment, by payment (the API's `freedOf`). */
export async function freedOfItem(
  reader: Reader,
  item: LocalLenderItem,
): Promise<{ freed: FreedMoney[]; allocations: Row[] }> {
  const allocations: Row[] = [];
  for (const id of item.ids) {
    allocations.push(
      ...(await reader.list(
        'DebtPaymentAllocation',
        item.kind === 'installment'
          ? { installmentId: id }
          : { occurrenceId: id },
      )),
    );
  }
  const byPayment = new Map<string, FreedMoney>();
  for (const a of allocations) {
    const payment = await reader.get('DebtPayment', String(a.paymentId));
    if (!payment) continue;
    const f = byPayment.get(payment.id) ?? {
      paymentId: payment.id,
      debtId: String(payment.debtId),
      amount: 0,
    };
    f.amount = cents(f.amount + num(a.amount));
    byPayment.set(payment.id, f);
  }
  const o = item.occurrence;
  if (
    item.kind === 'occurrence' &&
    allocations.length === 0 &&
    o?.status === 'paid' &&
    o.transactionId
  ) {
    const [payment] = await reader.list('DebtPayment', {
      debtId: item.debt.id,
      transactionId: o.transactionId,
    });
    if (payment) {
      const on =
        num(o.paidAmount ?? 0) > 0 ? num(o.paidAmount) : num(o.expectedAmount);
      byPayment.set(payment.id, {
        paymentId: payment.id,
        debtId: item.debt.id,
        amount: cents(Math.min(num(payment.amount), on)),
      });
    }
  }
  return {
    freed: [...byPayment.values()].filter((f) => f.amount > 0),
    allocations,
  };
}

/** `lenderPaymentItems`' answer for these loans and items. */
async function itemsAnswer(
  reader: Reader,
  target: { contactId?: unknown; debtId?: unknown },
  ledgers: DebtLedger[],
  items: LenderLoanItems[],
) {
  const contact = target.contactId
    ? await reader.get('Contact', String(target.contactId))
    : null;
  const first = ledgers[0]?.row;
  return {
    contactId: target.contactId ?? null,
    lenderName: String(contact?.name ?? first?.lenderName ?? first?.name ?? ''),
    totalDue: cents(items.reduce((sum, loan) => sum + loan.balance, 0)),
    loans: items.map((loan) => ({
      ...loan,
      items: loan.items.map((item) => ({
        ...item,
        dueDate: item.dueDate ? `${item.dueDate}T00:00:00.000Z` : null,
      })),
    })),
  };
}

export const lenderQueries: Record<string, RootResolver> = {
  async lenderPaymentItems(args, ctx) {
    const reader = readerOf(ctx);
    const ledgers = await lenderLoans(reader, ctx, args);
    const items = await lenderItems(reader, ctx, ledgers);
    return itemsAnswer(reader, args, ledgers, items);
  },

  async lenderReopenOptions(args, ctx) {
    const reader = readerOf(ctx);
    const item = await lenderItemById(reader, ctx, String(args.itemId));
    if (!item)
      throw new LocalRuleError(
        "Only a personal loan's payment moves its money",
      );
    const { freed } = await freedOfItem(reader, item);
    const ledgers = await lenderLoans(reader, ctx, item.target);
    const items = (await lenderItems(reader, ctx, ledgers))
      .map((loan) => ({
        ...loan,
        items: loan.items.filter((i) => !item.ids.includes(i.id)),
      }))
      .filter((loan) => loan.items.length > 0 || loan.extra > 0);
    return {
      reopenedIds: item.ids,
      freed: cents(freed.reduce((sum, f) => sum + f.amount, 0)),
      receivers: await itemsAnswer(reader, item.target, ledgers, items),
    };
  },
};
