import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma.service';
import { TransactionPaymentLink } from '../../common/types/models/transaction.model';

/** A debt's loanType (card_installments, personal…); null for older debts. */
type LoanKind = string | null | undefined;

/** The link a movement shows: installments win over a loan, a loan over a recurring payment. */
export function paymentLinkOf(found: {
  purchase: boolean;
  loanTypes: LoanKind[];
  recurring: boolean;
}): TransactionPaymentLink | null {
  if (found.purchase || found.loanTypes.includes('card_installments')) {
    return TransactionPaymentLink.installments;
  }
  if (found.loanTypes.length > 0) return TransactionPaymentLink.loan;
  return found.recurring ? TransactionPaymentLink.recurring : null;
}

/**
 * What each movement of a request pays (a recurring payment, a loan's
 * payment, a card purchase in installments): three queries for the whole
 * list, batched like DataLoader and cached for that request, so lists can
 * show it on every card.
 */
@Injectable()
export class PaymentLinkLoader {
  private readonly cache = new WeakMap<
    object,
    Map<string, Promise<TransactionPaymentLink | null>>
  >();
  private readonly pending = new WeakMap<
    object,
    Map<string, (link: TransactionPaymentLink | null) => void>
  >();

  constructor(private readonly prisma: PrismaService) {}

  load(
    request: object,
    transactionId: string,
  ): Promise<TransactionPaymentLink | null> {
    let cache = this.cache.get(request);
    if (!cache) {
      cache = new Map();
      this.cache.set(request, cache);
    }
    const cached = cache.get(transactionId);
    if (cached) return cached;

    let queue = this.pending.get(request);
    if (!queue) {
      const created = new Map<
        string,
        (link: TransactionPaymentLink | null) => void
      >();
      this.pending.set(request, created);
      queue = created;
      // Wait for the other resolvers of this tick to enqueue their ids.
      void Promise.resolve().then(() =>
        process.nextTick(() => {
          this.pending.delete(request);
          void this.flush(created);
        }),
      );
    }
    const waiting = queue;
    const promise = new Promise<TransactionPaymentLink | null>((resolve) =>
      waiting.set(transactionId, resolve),
    );
    cache.set(transactionId, promise);
    return promise;
  }

  private async flush(
    queue: Map<string, (link: TransactionPaymentLink | null) => void>,
  ): Promise<void> {
    const ids = [...queue.keys()];
    const [occurrences, payments, purchases] = await Promise.all([
      this.prisma.recurringOccurrence
        .findMany({
          where: { transactionId: { in: ids } },
          select: {
            transactionId: true,
            recurringExpense: {
              select: { debt: { select: { loanType: true } } },
            },
          },
        })
        .catch(() => []),
      this.prisma.debtPayment
        .findMany({
          where: { transactionId: { in: ids } },
          select: { transactionId: true, debt: { select: { loanType: true } } },
        })
        .catch(() => []),
      this.prisma.debt
        .findMany({
          where: { purchaseTransactionId: { in: ids } },
          select: { purchaseTransactionId: true },
        })
        .catch(() => []),
    ]);

    const found = new Map<
      string,
      { purchase: boolean; loanTypes: LoanKind[]; recurring: boolean }
    >();
    const entry = (id: string) => {
      let row = found.get(id);
      if (!row) {
        row = { purchase: false, loanTypes: [], recurring: false };
        found.set(id, row);
      }
      return row;
    };
    for (const o of occurrences) {
      if (!o.transactionId) continue;
      const debt = o.recurringExpense.debt;
      // A loan's scheduled payment is the loan's, not a recurring expense's.
      if (debt) entry(o.transactionId).loanTypes.push(debt.loanType);
      else entry(o.transactionId).recurring = true;
    }
    for (const p of payments) {
      if (p.transactionId)
        entry(p.transactionId).loanTypes.push(p.debt.loanType);
    }
    for (const d of purchases) {
      if (d.purchaseTransactionId)
        entry(d.purchaseTransactionId).purchase = true;
    }
    for (const [id, resolve] of queue) {
      const row = found.get(id);
      resolve(row ? paymentLinkOf(row) : null);
    }
  }
}
