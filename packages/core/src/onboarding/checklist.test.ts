import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import { withGuideMark } from './api';
import {
  EMPTY_PROGRESS,
  buildChecklistView,
  progressOf,
  signalsOf,
  type OnboardingSignals,
} from './checklist';
import type { GuideContext } from './guides';

const { t } = testLocalizer();
const ctx: GuideContext = {
  bankSync: 'off',
  advisor: true,
  hasCreditCard: false,
};
const none: OnboardingSignals = {
  accounts: 0,
  cardsWithoutTerms: 0,
  hasCreditCard: false,
  debts: 0,
  recurring: 0,
  movements: 0,
  ownCategories: 0,
  aliases: 0,
};
const doneKeys = (view: ReturnType<typeof buildChecklistView>) =>
  view.steps.filter((s) => s.done).map((s) => s.key);

describe('setup checklist', () => {
  it('starts with nothing done, expanded and visible', () => {
    const view = buildChecklistView(none, EMPTY_PROGRESS, ctx, t);
    assert.equal(view.visible, true);
    assert.equal(view.collapsedByDefault, false);
    assert.deepEqual([view.done, view.total, view.allDone], [0, 7, false]);
    assert.equal(view.progressLabel, '0 de 7');
    assert.equal(view.steps[0]?.title, 'Agrega tus cuentas');
    const debts = view.steps.find((s) => s.key === 'debts');
    assert.deepEqual(
      [debts?.skippable, debts?.skipLabel],
      [true, 'No tengo deudas'],
    );
    assert.equal(
      view.steps.find((s) => s.key === 'settings')?.skippable,
      false,
    );
  });

  it('needs an account besides cash and every card with its terms', () => {
    const view = (s: Partial<OnboardingSignals>) =>
      doneKeys(buildChecklistView({ ...none, ...s }, EMPTY_PROGRESS, ctx, t));
    assert.ok(!view({ accounts: 0 }).includes('accounts'));
    assert.ok(
      !view({ accounts: 2, cardsWithoutTerms: 1 }).includes('accounts'),
    );
    assert.ok(view({ accounts: 1 }).includes('accounts'));
  });

  it('ticks data steps, skipped steps and guides seen', () => {
    const progress = {
      ...EMPTY_PROGRESS,
      guidesSkipped: ['debts' as const],
      guidesSeen: ['settings' as const, 'categories' as const],
    };
    const view = buildChecklistView(
      { ...none, movements: 3, recurring: 1 },
      progress,
      ctx,
      t,
    );
    assert.deepEqual(doneKeys(view), [
      'movements',
      'recurring',
      'debts',
      'categories',
      'settings',
    ]);
    const debts = view.steps.find((s) => s.key === 'debts')!;
    assert.deepEqual(
      [debts.skipped, debts.skippable, debts.skipLabel],
      [true, false, null],
    );
    // A guide seen doesn't tick a step its data decides.
    const seenOnly = buildChecklistView(
      none,
      { ...EMPTY_PROGRESS, guidesSeen: ['movements', 'debts'] },
      ctx,
      t,
    );
    assert.deepEqual(doneKeys(seenOnly), []);
  });

  it('ticks categories with an own category or an automatic name', () => {
    assert.ok(
      doneKeys(
        buildChecklistView({ ...none, aliases: 1 }, EMPTY_PROGRESS, ctx, t),
      ).includes('categories'),
    );
    assert.ok(
      doneKeys(
        buildChecklistView(
          { ...none, ownCategories: 1 },
          EMPTY_PROGRESS,
          ctx,
          t,
        ),
      ).includes('categories'),
    );
  });

  it('leaves the advisor out without its flag', () => {
    const view = buildChecklistView(
      none,
      EMPTY_PROGRESS,
      { ...ctx, advisor: false },
      t,
    );
    assert.equal(view.total, 6);
    assert.ok(!view.steps.some((s) => s.key === 'advisor'));
  });

  it('starts collapsed for users who already set things up, and hides when asked', () => {
    const existing = buildChecklistView(
      { ...none, accounts: 3, movements: 200 },
      EMPTY_PROGRESS,
      ctx,
      t,
    );
    assert.equal(existing.collapsedByDefault, true);
    const hidden = buildChecklistView(
      none,
      { ...EMPTY_PROGRESS, checklistHiddenAt: '2026-12-01T00:00:00.000Z' },
      ctx,
      t,
    );
    assert.equal(hidden.visible, false);
  });

  it('is all done with every step', () => {
    const progress = {
      ...EMPTY_PROGRESS,
      guidesSeen: ['settings' as const, 'advisor' as const],
    };
    const view = buildChecklistView(
      {
        ...none,
        accounts: 1,
        movements: 1,
        recurring: 1,
        debts: 1,
        aliases: 1,
      },
      progress,
      ctx,
      t,
    );
    assert.equal(view.allDone, true);
  });

  it('reads the signals query', () => {
    const signals = signalsOf({
      accounts: {
        edges: [
          {
            node: {
              id: 'cash',
              type: 'cash',
              isDefaultCash: true,
              creditCardTerms: null,
            },
          },
          {
            node: {
              id: 'card',
              type: 'credit',
              isDefaultCash: false,
              creditCardTerms: null,
            },
          },
          {
            node: {
              id: 'card2',
              type: 'credit',
              creditCardTerms: { statementDay: 3 },
            },
          },
        ],
      },
      debts: { totalCount: 2 },
      recurringExpenses: { totalCount: 0 },
      transactions: { totalCount: 5 },
      categories: [
        { id: 'a', editable: false },
        { id: 'b', editable: true },
      ],
      merchantAliases: [],
    });
    assert.deepEqual(signals, {
      accounts: 2,
      cardsWithoutTerms: 1,
      hasCreditCard: true,
      debts: 2,
      recurring: 0,
      movements: 5,
      ownCategories: 1,
      aliases: 0,
    });
  });

  it('keeps known guides from the server and applies marks locally', () => {
    const progress = progressOf({
      guidesSeen: ['accounts', 'future'],
      guidesSkipped: null,
    });
    assert.deepEqual(progress.guidesSeen, ['accounts']);
    const skipped = withGuideMark(progress, 'debts', 'skipped');
    assert.deepEqual(skipped.guidesSkipped, ['debts']);
    const reset = withGuideMark(
      withGuideMark(skipped, 'debts', 'seen'),
      'debts',
      'reset',
    );
    assert.deepEqual(
      [reset.guidesSeen, reset.guidesSkipped],
      [['accounts'], []],
    );
  });
});
