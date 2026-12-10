import { ValidationError } from '../../../common/exceptions/graphql-error.exception';
import {
  CreateDebtInput,
  CreateDebtPaymentInput,
  RecordDebtPaymentInput,
  RecordLenderPaymentInput,
  ReopenLenderPaymentInput,
  UpdateDebtInput,
  UpdateLoanInput,
} from '../../debts/dto/debt.dto';
import { contactRef, occurrenceRef } from './refs';
import {
  checkedBy,
  input,
  optionalId,
  required,
  restore,
  text,
  type Handler,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Debts and loans and their payments (a loan's purchases: debt-charge.handler). */
export function debtHandlers(deps: HandlerDeps): Handlers {
  const { prisma, debts, loans } = deps;
  const checked = checkedBy(prisma);
  /** One payment to a lender (all their loans, or one loan). */
  const recordLenderPayment: Handler = async (userId, op, sync) => {
    const value = await input(RecordLenderPaymentInput, op.args?.input);
    value.contactId = await contactRef(prisma, userId, value.contactId);
    // Installment ids are the same on both sides; payments may be virtual.
    const ref = (id: string) =>
      id.includes('#') ? Promise.resolve(id) : occurrenceRef(deps, userId, id);
    value.itemIds = await Promise.all((value.itemIds ?? []).map(ref));
    if (value.receiverId) value.receiverId = await ref(value.receiverId);
    const paymentIds = op.args?.paymentIds as
      | Record<string, unknown>
      | undefined;
    return deps.lenderPayments.record(userId, value, {
      transactionId: optionalId(op.args?.transactionId),
      paymentIds: paymentIds
        ? Object.fromEntries(
            Object.entries(paymentIds).flatMap(([debtId, id]) => {
              const own = optionalId(id);
              return own ? [[debtId, own]] : [];
            }),
          )
        : undefined,
      clientWrittenAt: sync.clientWrittenAt,
    });
  };
  return {
    'Debt.restore': restore(async (row, related, userId, newId, sync) => {
      const charges = related.charges ?? [];
      const principal =
        Number(row.principal ?? 0) ||
        charges.reduce((sum, c) => sum + Number(c.principal ?? 0), 0);
      const common = {
        name: row.name,
        description: row.description ?? undefined,
        kind: row.kind,
        principal,
        interestRateAnnual:
          row.interestRateAnnual === null ||
          row.interestRateAnnual === undefined
            ? undefined
            : Number(row.interestRateAnnual),
        startDate: row.startDate ? text(row.startDate) : undefined,
        lenderName: row.lenderName ?? undefined,
        lenderContactId: row.lenderContactId ?? undefined,
        linkedAccountId: row.linkedAccountId ?? undefined,
      };
      const ids = { id: newId, clientWrittenAt: sync.clientWrittenAt };
      if (!row.loanType) {
        return debts.create(
          userId,
          await input(CreateDebtInput, {
            ...common,
            minPaymentAmount:
              row.minPaymentAmount === null ||
              row.minPaymentAmount === undefined
                ? undefined
                : Number(row.minPaymentAmount),
            dueDate: row.dueDate ? text(row.dueDate) : undefined,
          }),
          ids,
        );
      }
      // A loan comes back with its terms; its payments and charges don't.
      const first = charges[0];
      return loans.create(
        userId,
        await input(CreateDebtInput, {
          ...common,
          loanType: row.loanType,
          paymentFrequency: row.paymentFrequency ?? undefined,
          installmentsTotal: row.installmentsTotal ?? undefined,
          installmentAmount:
            row.installmentAmount === null ||
            row.installmentAmount === undefined
              ? undefined
              : Number(row.installmentAmount),
          totalToRepay:
            row.totalToRepay === null || row.totalToRepay === undefined
              ? undefined
              : Number(row.totalToRepay),
          interestMode: row.interestMode ?? undefined,
          includesVat: Boolean(row.includesVat),
          openingFee:
            row.openingFee === null || row.openingFee === undefined
              ? undefined
              : Number(row.openingFee),
          periodicFee:
            row.periodicFee === null || row.periodicFee === undefined
              ? undefined
              : Number(row.periodicFee),
          firstPaymentDate: first?.firstPaymentDate
            ? text(first.firstPaymentDate)
            : undefined,
          lendingMethod: row.lendingMethod ?? undefined,
          destination: 'purchase',
          // A card plan the user had put in the card's balance stays there
          // (the balance still has it; nothing is added again).
          cardBalance:
            row.loanType === 'card_installments' && row.cardBalanceFrom
              ? 'included'
              : undefined,
        }),
        undefined,
        ids,
      );
    }),
    'DebtPayment.restore': restore(async (row, _related, userId, newId) => {
      if (!row.isHistorical)
        throw new ValidationError(
          'A payment made with a movement comes back with that movement',
        );
      return debts.createPayment(
        userId,
        await input(CreateDebtPaymentInput, {
          debtId: row.debtId,
          isHistorical: true,
          amount: Number(row.amount),
          date: String(row.date),
        }),
        { paymentId: newId },
      );
    }),
    'Debt.create': async (userId, op, sync) => {
      const value = await input(CreateDebtInput, op.args?.input);
      value.lenderContactId = await contactRef(
        prisma,
        userId,
        value.lenderContactId,
      );
      const ids = {
        id: value.mergeIntoDebtId ? undefined : required(op.entityId),
        clientWrittenAt: sync.clientWrittenAt,
      };
      return value.loanType
        ? loans.create(userId, value, undefined, ids)
        : debts.create(userId, value, ids);
    },
    // Paso a meses: the bank's credit that reversed the plan's purchase.
    // Movements keep the device's ids (claimed on create).
    'Debt.linkInstallmentsReversal': checked('Debt', (userId, op) =>
      deps.reversals.link(
        userId,
        required(op.entityId),
        required(optionalId(op.args?.transactionId)),
        optionalId(op.args?.purchaseTransactionId) ?? null,
      ),
    ),
    'Debt.unlinkInstallmentsReversal': checked('Debt', (userId, op) =>
      deps.reversals.unlink(userId, required(op.entityId)),
    ),
    'Debt.update': checked('Debt', async (userId, op) =>
      debts.update(
        required(op.entityId),
        userId,
        await input(UpdateDebtInput, op.args?.input),
      ),
    ),
    'Debt.updateLoan': checked('Debt', async (userId, op) => {
      const value = await input(UpdateLoanInput, op.args?.input);
      value.lenderContactId = await contactRef(
        prisma,
        userId,
        value.lenderContactId,
      );
      return loans.update(userId, required(op.entityId), value);
    }),
    'Debt.delete': checked('Debt', (userId, op) =>
      debts.delete(required(op.entityId), userId),
    ),
    'Debt.recordPayment': async (userId, op, sync) => {
      const value = await input(RecordDebtPaymentInput, op.args?.input);
      if (value.occurrenceId)
        value.occurrenceId = await occurrenceRef(
          deps,
          userId,
          value.occurrenceId,
        );
      if (value.occurrenceIds) {
        value.occurrenceIds = await Promise.all(
          value.occurrenceIds.map((id) => occurrenceRef(deps, userId, id)),
        );
      }
      return loans.recordPayment(userId, value, {
        transactionId: optionalId(op.args?.transactionId),
        paymentId: optionalId(op.args?.paymentId),
        clientWrittenAt: sync.clientWrittenAt,
      });
    },
    'Debt.recordLenderPayment': recordLenderPayment,
    'Debt.reopenLenderPayment': async (userId, op) => {
      const value = await input(ReopenLenderPaymentInput, op.args?.input);
      const ref = (id: string) =>
        id.includes('#')
          ? Promise.resolve(id)
          : occurrenceRef(deps, userId, id);
      value.itemId = await ref(value.itemId);
      value.itemIds = await Promise.all((value.itemIds ?? []).map(ref));
      if (value.receiverId) value.receiverId = await ref(value.receiverId);
      return deps.lenderPayments.reopen(userId, value);
    },
    'Contact.recordLenderPayment': recordLenderPayment,
    'Debt.createPayment': async (userId, op) =>
      debts.createPayment(
        userId,
        await input(CreateDebtPaymentInput, op.args?.input),
        {
          paymentId: optionalId(op.args?.paymentId),
        },
      ),
    'DebtPayment.delete': checked('DebtPayment', (userId, op) =>
      debts.deleteHistoricalPayment(required(op.entityId), userId),
    ),
  };
}
