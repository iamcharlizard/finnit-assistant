import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  applyEntrySuggestion,
  NO_ENTRY_SUGGESTION,
  shouldAskPayment,
  suggestedMarks,
  suggestEntryVariables,
  touchEntryField,
  withAiCategory,
  type EntrySuggestion,
} from './entry-suggestion';
import { emptyEntryDraft, type EntryDraft } from './form';

const draft = (patch: Partial<EntryDraft> = {}): EntryDraft => ({
  ...emptyEntryDraft('expense', '2026-12-06'),
  merchant: 'Netflix',
  ...patch,
});

const netflix: EntrySuggestion = {
  categoryId: 'streaming',
  categorySource: 'history',
  accountId: 'card',
  accountSource: 'history',
  payment: { occurrenceId: 'occ-1', expenseId: 'rec-1', dueDate: '2026-12-09T00:00:00.000Z', name: 'Netflix', amount: 219 },
};

describe('suggestEntryVariables', () => {
  it('asks with the name, the amount and the date', () => {
    assert.deepEqual(suggestEntryVariables(draft({ amount: '$219.00' })), {
      input: { name: 'Netflix', amount: 219, type: 'expense', date: '2026-12-06', useAi: false },
    });
    assert.equal(suggestEntryVariables(draft({ amount: 'x' }), true)?.input.amount, null);
    assert.equal(suggestEntryVariables(draft({ amount: '' }), true)?.input.useAi, true);
  });

  it('waits for a name of 3+ characters', () => {
    assert.equal(suggestEntryVariables(draft({ merchant: ' Ne ' })), null);
  });
});

describe('applyEntrySuggestion', () => {
  it('fills the empty fields and marks them', () => {
    const next = applyEntrySuggestion(draft(), netflix, new Set(['occ-1']));
    assert.equal(next.categoryId, 'streaming');
    assert.equal(next.accountId, 'card');
    assert.equal(next.pays, 'occ-1');
    assert.deepEqual(suggestedMarks(next), { category: 'history', account: 'history', payment: 'occ-1' });
  });

  it('marks the AI category apart', () => {
    const next = applyEntrySuggestion(draft(), { ...NO_ENTRY_SUGGESTION, categoryId: 'fun', categorySource: 'ai' });
    assert.equal(suggestedMarks(next).category, 'ai');
  });

  it('never replaces a prefill or what the user changed', () => {
    const prefilled = draft({ accountId: 'cash', pays: 'occ-9', categoryId: 'food' });
    assert.equal(applyEntrySuggestion(prefilled, netflix), prefilled);

    const touched = touchEntryField(draft(), 'account', { accountId: undefined });
    const next = applyEntrySuggestion(touched, netflix);
    assert.equal(next.accountId, undefined);
    assert.equal(next.categoryId, 'streaming');

    const picked = draft({ categoryPicked: true });
    assert.equal(applyEntrySuggestion(picked, netflix).categoryId, undefined);
  });

  it('replaces or clears an earlier suggestion when the name changes', () => {
    const first = applyEntrySuggestion(draft(), netflix, new Set(['occ-1']));
    const other = applyEntrySuggestion(first, { ...NO_ENTRY_SUGGESTION, categoryId: 'music', categorySource: 'rule' });
    assert.equal(other.categoryId, 'music');
    assert.equal(other.accountId, undefined);
    assert.equal(other.pays, null);
    assert.deepEqual(suggestedMarks(other), { category: 'history', account: null, payment: null });
  });

  it('keeps a value the user picked over an earlier suggestion', () => {
    const first = applyEntrySuggestion(draft(), netflix);
    const changed = touchEntryField(first, 'category', { categoryId: 'food' });
    assert.equal(suggestedMarks(changed).category, null);
    assert.equal(applyEntrySuggestion(changed, NO_ENTRY_SUGGESTION).categoryId, 'food');
  });

  it('only takes a payment the form can pay, and only for expenses', () => {
    assert.equal(applyEntrySuggestion(draft(), netflix, new Set(['other'])).pays, undefined);
    const income = draft({ type: 'income' });
    assert.equal(applyEntrySuggestion(income, netflix).pays, undefined);
  });

  it('returns the same draft when nothing changes', () => {
    const first = applyEntrySuggestion(draft(), netflix);
    assert.equal(applyEntrySuggestion(first, netflix), first);
    const empty = draft();
    assert.equal(applyEntrySuggestion(empty, NO_ENTRY_SUGGESTION), empty);
  });
});

describe('withAiCategory', () => {
  it("adds the AI's category only when the history had none", () => {
    const ai = { ...NO_ENTRY_SUGGESTION, categoryId: 'fun', categorySource: 'ai' as const };
    assert.equal(withAiCategory(netflix, ai).categoryId, 'streaming');
    const merged = withAiCategory({ ...netflix, categoryId: null, categorySource: null }, ai);
    assert.equal(merged.categoryId, 'fun');
    assert.equal(merged.accountId, 'card');
  });
});

describe('shouldAskPayment', () => {
  it('asks only when no payment was proposed or chosen', () => {
    assert.equal(shouldAskPayment(draft()), true);
    const suggested = applyEntrySuggestion(draft(), netflix);
    assert.equal(shouldAskPayment(suggested), false);
    const undone = touchEntryField(suggested, 'pays', { pays: null });
    assert.equal(shouldAskPayment(undone), false);
  });
});
