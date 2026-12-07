/**
 * One payment to a person, answered on the device like the API answers it
 * (`lenderPaymentItems`): their personal loans still owed, each with its
 * open installments or scheduled payments (`lenderItemsOf` from
 * `@finnit/rules`).
 */
import {
  lenderItemsOf,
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
import { LocalRuleError } from './recurring';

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

export const lenderQueries: Record<string, RootResolver> = {
  async lenderPaymentItems(args, ctx) {
    const reader = readerOf(ctx);
    const ledgers = await lenderLoans(reader, ctx, args);
    const items = await lenderItems(reader, ctx, ledgers);
    const contact = args.contactId
      ? await reader.get('Contact', String(args.contactId))
      : null;
    const first = ledgers[0]?.row;
    return {
      contactId: args.contactId ?? null,
      lenderName: String(
        contact?.name ?? first?.lenderName ?? first?.name ?? '',
      ),
      totalDue: cents(items.reduce((sum, loan) => sum + loan.balance, 0)),
      loans: items.map((loan) => ({
        ...loan,
        items: loan.items.map((item) => ({
          ...item,
          dueDate: item.dueDate ? `${item.dueDate}T00:00:00.000Z` : null,
        })),
      })),
    };
  },
};
