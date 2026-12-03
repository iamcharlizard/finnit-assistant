import { todayKey } from '../finance/dates';
import type { SaveTarget } from './api';
import {
  formOfExpense,
  formOfSuggestion,
  newRecurringForm,
  type RecurringForm,
} from './form';
import type { ApiRecurringExpense, ApiRecurringSuggestion } from './types';

/** What the recurring expense dialog opens on. */
export type ExpenseDialogSubject =
  | { mode: 'create' }
  | { mode: 'edit'; expense: ApiRecurringExpense }
  | { mode: 'suggestion'; suggestion: ApiRecurringSuggestion };

/** The dialog's first values and where saving them goes. */
export function expenseDialogStart(
  subject: ExpenseDialogSubject,
  currency: string,
  today: string = todayKey(),
): { form: RecurringForm; target: SaveTarget } {
  if (subject.mode === 'edit') {
    const form = formOfExpense(subject.expense);
    return {
      form,
      target: { mode: 'edit', id: subject.expense.id, initial: form },
    };
  }
  if (subject.mode === 'suggestion') {
    const form = formOfSuggestion(subject.suggestion);
    return {
      form,
      target: {
        mode: 'suggestion',
        fingerprint: subject.suggestion.fingerprint,
        initial: form,
      },
    };
  }
  return {
    form: newRecurringForm({ today, currency }),
    target: { mode: 'create' },
  };
}
