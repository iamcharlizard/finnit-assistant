import {
  LenderReopenRequiredError,
  ValidationError,
} from '../../../common/exceptions/graphql-error.exception';
import { UpdateCardInstallmentInput } from '../../debts/dto/debt.dto';
import {
  CreateRecurringExpenseInput,
  UpdateRecurringExpenseInput,
} from '../../recurring-expenses/dto/recurring-expense.dto';
import { occurrenceId, pendingMatch } from './refs';
import {
  checkedBy,
  input,
  optionalId,
  required,
  restore,
  text,
  validDate,
  type HandlerDeps,
  type Handlers,
} from './shared';

/** Recurring expenses, their scheduled payments and doubtful bank matches. */
export function recurringHandlers(deps: HandlerDeps): Handlers {
  const { prisma, recurring, loans, cardInstallments, recurringMatches } = deps;
  const checked = checkedBy(prisma);
  return {
    'RecurringExpense.restore': restore(
      async (row, _related, userId, newId, sync) => {
        if (row.debtId)
          throw new ValidationError(
            "A loan's payments come back with the loan",
          );
        return recurring.create(
          userId,
          await input(CreateRecurringExpenseInput, {
            name: row.name,
            kind: row.kind,
            trackingMode: row.trackingMode,
            frequency: row.frequency,
            interval: row.interval ?? undefined,
            startDate: text(row.startDate),
            endDate: row.endDate ? text(row.endDate) : undefined,
            amount: Number(row.amount),
            isVariableAmount: Boolean(row.isVariableAmount),
            currency: row.currency ?? undefined,
            accountId: row.accountId ?? undefined,
            categoryId: row.categoryId ?? undefined,
            merchantPattern: row.merchantPattern ?? undefined,
            notes: row.notes ?? undefined,
          }),
          { id: newId, clientWrittenAt: sync.clientWrittenAt },
        );
      },
    ),
    'RecurringExpense.create': async (userId, op, sync) =>
      recurring.create(
        userId,
        await input(CreateRecurringExpenseInput, op.args?.input),
        { id: required(op.entityId), clientWrittenAt: sync.clientWrittenAt },
      ),
    'RecurringExpense.update': checked('RecurringExpense', async (userId, op) =>
      recurring.update(
        required(op.entityId),
        userId,
        await input(UpdateRecurringExpenseInput, op.args?.input),
      ),
    ),
    'RecurringExpense.delete': checked('RecurringExpense', (userId, op) =>
      recurring.delete(required(op.entityId), userId),
    ),
    'RecurringOccurrence.pay': checked(
      'RecurringOccurrence',
      async (userId, op) =>
        recurring.markOccurrencePaid(
          await occurrenceId(deps, userId, op),
          userId,
          optionalId(op.args?.transactionId),
        ),
    ),
    // Answered meanwhile (another device, or the payment got paid): done.
    'RecurringMatchSuggestion.accept': checked(
      'RecurringMatchSuggestion',
      async (userId, op) => {
        const id = required(op.entityId);
        if (!(await pendingMatch(prisma, userId, id))) return true;
        return recurringMatches.accept(userId, id);
      },
    ),
    'RecurringMatchSuggestion.dismiss': checked(
      'RecurringMatchSuggestion',
      async (userId, op) => {
        const id = required(op.entityId);
        if (!(await pendingMatch(prisma, userId, id))) return true;
        return recurringMatches.dismiss(userId, id);
      },
    ),
    'RecurringOccurrence.skip': checked(
      'RecurringOccurrence',
      async (userId, op) =>
        recurring.skipOccurrence(await occurrenceId(deps, userId, op), userId),
    ),
    'RecurringOccurrence.reopen': checked(
      'RecurringOccurrence',
      async (userId, op) => {
        const id = await occurrenceId(deps, userId, op);
        try {
          return await recurring.reopenOccurrence(id, userId);
        } catch (error) {
          // Older apps reopen a personal loan's payment the old way: its
          // money goes to the person's other open payments, oldest first.
          if (!(error instanceof LenderReopenRequiredError)) throw error;
          await deps.lenderPayments.reopen(userId, { itemId: id });
          return true;
        }
      },
    ),
    'RecurringOccurrence.reschedule': checked(
      'RecurringOccurrence',
      async (userId, op) =>
        loans.reschedulePayment(
          userId,
          await occurrenceId(deps, userId, op),
          validDate(op.args?.dueDate),
        ),
    ),
    'RecurringOccurrence.updateCardInstallment': checked(
      'RecurringOccurrence',
      async (userId, op) =>
        cardInstallments.updateInstallment(
          userId,
          await input(UpdateCardInstallmentInput, {
            ...((op.args?.input as object | undefined) ?? {}),
            occurrenceId: await occurrenceId(deps, userId, op),
          }),
        ),
    ),
  };
}
