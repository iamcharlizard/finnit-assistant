/**
 * The expense/income form's suggestions: once a name is typed, the API (or
 * the device offline) answers `suggestEntryFields` with the category, the
 * account and the scheduled payment it looks like. They only fill fields
 * the user hasn't touched and that no prefill set (a receipt, a payment, a
 * screen's account); a field keeps a mark while it holds the suggested
 * value, for the "Sugerida" pill, and a later name replaces or clears it.
 * Shared by the web and the mobile app.
 */
import type { DayKey } from '../finance/dates';
import { merchantQuery, parseAmount, type EntryDraft } from './form';

export const SUGGEST_ENTRY_FIELDS_QUERY = `query SuggestEntryFields($input: SuggestEntryFieldsInput!) {
  suggestEntryFields(input: $input) {
    categoryId categorySource accountId accountSource
    payment { occurrenceId expenseId dueDate name amount }
  }
}`;

export type EntryCategorySource = 'rule' | 'alias' | 'history' | 'ai';

export interface EntrySuggestion {
  categoryId: string | null;
  categorySource: EntryCategorySource | null;
  accountId: string | null;
  accountSource: 'history' | null;
  /** Expenses only. */
  payment: {
    occurrenceId: string;
    expenseId: string;
    dueDate: string;
    name: string;
    amount: number;
  } | null;
}

export interface SuggestEntryFieldsResult {
  suggestEntryFields: EntrySuggestion;
}

/** No suggestion: clears what an earlier name suggested. */
export const NO_ENTRY_SUGGESTION: EntrySuggestion = {
  categoryId: null,
  categorySource: null,
  accountId: null,
  accountSource: null,
  payment: null,
};

/** The fields a suggestion may fill. */
export type EntryField = 'category' | 'account' | 'pays';

/** What a field holds because it was suggested (and by whom). */
export interface EntrySuggested {
  category?: { id: string; by: 'history' | 'ai' };
  account?: { id: string; by: 'history' };
  payment?: { occurrenceId: string };
}

/** The suggestion's question for what the form holds, or null when the name is too short. */
export function suggestEntryVariables(
  draft: Pick<EntryDraft, 'merchant' | 'amount' | 'type' | 'date'>,
  useAi = false,
): { input: { name: string; amount: number | null; type: EntryDraft['type']; date: DayKey | null; useAi: boolean } } | null {
  const name = merchantQuery(draft.merchant);
  if (!name) return null;
  const amount = parseAmount(draft.amount);
  return {
    input: {
      name,
      amount: amount !== null && amount > 0 ? amount : null,
      type: draft.type,
      date: draft.date ?? null,
      useAi,
    },
  };
}

/** The history's answer with the AI's category when the history had none. */
export function withAiCategory(base: EntrySuggestion, ai: EntrySuggestion | null | undefined): EntrySuggestion {
  if (base.categoryId || !ai?.categoryId) return base;
  return { ...base, categoryId: ai.categoryId, categorySource: ai.categorySource };
}

const isTouched = (draft: EntryDraft, field: EntryField) =>
  Boolean(draft.touched?.includes(field)) || (field === 'category' && draft.categoryPicked);

/**
 * The draft with a suggestion applied: each field the user hasn't touched
 * and that is empty or still holds an earlier suggestion takes the new one
 * (or is cleared when there is none). The payment is only taken when it is
 * one the form can pay (`payable`). Returns the same object when nothing
 * changes, so it can run in an effect.
 */
export function applyEntrySuggestion(
  draft: EntryDraft,
  suggestion: EntrySuggestion,
  payable?: ReadonlySet<string>,
): EntryDraft {
  const marks = draft.suggested ?? {};
  const next: EntrySuggested = {};
  const patch: Partial<EntryDraft> = {};

  const categoryOurs = marks.category && draft.categoryId === marks.category.id;
  if (!isTouched(draft, 'category') && (!draft.categoryId || categoryOurs)) {
    if (suggestion.categoryId) {
      patch.categoryId = suggestion.categoryId;
      next.category = { id: suggestion.categoryId, by: suggestion.categorySource === 'ai' ? 'ai' : 'history' };
    } else if (categoryOurs) {
      patch.categoryId = undefined;
    }
  }

  const accountOurs = marks.account && draft.accountId === marks.account.id;
  if (!isTouched(draft, 'account') && (!draft.accountId || accountOurs)) {
    if (suggestion.accountId) {
      patch.accountId = suggestion.accountId;
      next.account = { id: suggestion.accountId, by: 'history' };
    } else if (accountOurs) {
      patch.accountId = undefined;
    }
  }

  const paysOurs = marks.payment && draft.pays === marks.payment.occurrenceId;
  const payment =
    draft.type === 'expense' && suggestion.payment && (!payable || payable.has(suggestion.payment.occurrenceId))
      ? suggestion.payment.occurrenceId
      : null;
  if (!isTouched(draft, 'pays') && (!draft.pays || paysOurs)) {
    if (payment) {
      patch.pays = payment;
      next.payment = { occurrenceId: payment };
    } else if (paysOurs) {
      patch.pays = null;
    }
  }

  const unchanged =
    (!('categoryId' in patch) || patch.categoryId === draft.categoryId) &&
    (!('accountId' in patch) || patch.accountId === draft.accountId) &&
    (!('pays' in patch) || (patch.pays ?? null) === (draft.pays ?? null)) &&
    sameMarks(marks, next);
  if (unchanged) return draft;
  return { ...draft, ...patch, suggested: next };
}

function sameMarks(a: EntrySuggested, b: EntrySuggested): boolean {
  return (
    a.category?.id === b.category?.id &&
    a.category?.by === b.category?.by &&
    a.account?.id === b.account?.id &&
    a.payment?.occurrenceId === b.payment?.occurrenceId
  );
}

/**
 * A change the user made to a field: it is theirs from now on (no
 * suggestion replaces it) and loses its "Sugerida" mark.
 */
export function touchEntryField(draft: EntryDraft, field: EntryField, patch: Partial<EntryDraft> = {}): EntryDraft {
  const touched = draft.touched?.includes(field) ? draft.touched : [...(draft.touched ?? []), field];
  const suggested = { ...draft.suggested };
  delete suggested[field === 'pays' ? 'payment' : field];
  return {
    ...draft,
    ...patch,
    touched,
    suggested,
    ...(field === 'category' && { categoryPicked: true }),
  };
}

/** Which suggestion a field shows now: its mark, while it still holds that value. */
export function suggestedMarks(draft: EntryDraft): {
  category: 'history' | 'ai' | null;
  account: 'history' | null;
  payment: string | null;
} {
  const s = draft.suggested ?? {};
  return {
    category: s.category && s.category.id === draft.categoryId ? s.category.by : null,
    account: s.account && s.account.id === draft.accountId ? s.account.by : null,
    payment: s.payment && draft.type === 'expense' && s.payment.occurrenceId === draft.pays ? s.payment.occurrenceId : null,
  };
}

/**
 * Whether to ask "¿Es el pago de…?" after saving: only when the form didn't
 * already propose a payment (taken or undone by the user) nor the user chose
 * one.
 */
export function shouldAskPayment(draft: EntryDraft): boolean {
  return !draft.pays && !draft.suggested?.payment && !draft.touched?.includes('pays');
}
