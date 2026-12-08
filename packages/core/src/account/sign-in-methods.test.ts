import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { GraphqlRequestError } from '../graphql/request';
import { testLocalizer } from '../i18n/testing';
import {
  EMPTY_PASSWORD_FORM,
  SET_PASSWORD_MUTATION,
  SIGN_IN_METHOD_REASONS,
  setPassword,
  signInMethodErrorKey,
  validatePasswordForm,
} from './sign-in-methods';

const good = {
  current: '',
  next: 'a-long-password',
  confirm: 'a-long-password',
};

describe('validatePasswordForm', () => {
  it('asks for the current password only when there is one', () => {
    assert.equal(validatePasswordForm(good, false), null);
    assert.deepEqual(validatePasswordForm(good, true), {
      field: 'current',
      error: 'currentPasswordRequired',
    });
    assert.equal(validatePasswordForm({ ...good, current: 'old' }, true), null);
  });

  it('checks length and confirmation', () => {
    assert.equal(
      validatePasswordForm(EMPTY_PASSWORD_FORM, false)?.error,
      'passwordTooShort',
    );
    const long = 'x'.repeat(129);
    assert.equal(
      validatePasswordForm({ current: '', next: long, confirm: long }, false)
        ?.error,
      'passwordTooLong',
    );
    assert.deepEqual(
      validatePasswordForm({ ...good, confirm: 'something-else' }, false),
      { field: 'confirm', error: 'passwordMismatch' },
    );
  });
});

describe('setPassword', () => {
  it('sends the current password only when the account has one', async () => {
    const calls: unknown[][] = [];
    const run = (<T>(query: string, variables?: Record<string, unknown>) => {
      calls.push([query, variables]);
      return Promise.resolve({
        setPassword: { hasPassword: true, hasGoogle: true, hasApple: false },
      } as T);
    }) as Parameters<typeof setPassword>[0];
    await setPassword(run, { ...good, current: 'old' }, false);
    assert.deepEqual(calls[0], [
      SET_PASSWORD_MUTATION,
      { input: { newPassword: good.next } },
    ]);
    await setPassword(run, { ...good, current: 'old' }, true);
    assert.deepEqual(calls[1], [
      SET_PASSWORD_MUTATION,
      { input: { currentPassword: 'old', newPassword: good.next } },
    ]);
  });
});

describe('signInMethodErrorKey', () => {
  it('maps the API reason, else a generic error', () => {
    const refused = new GraphqlRequestError(
      'x',
      'VALIDATION_ERROR',
      true,
      'currentPasswordInvalid',
    );
    assert.equal(
      signInMethodErrorKey(refused),
      'settings.account.signIn.errors.currentPasswordInvalid',
    );
    assert.equal(
      signInMethodErrorKey(new Error('boom')),
      'settings.account.signIn.errors.failed',
    );
    assert.equal(
      signInMethodErrorKey(new GraphqlRequestError('x', 'X', true, 'other')),
      'settings.account.signIn.errors.failed',
    );
  });

  it('maps too many tries to its own text', () => {
    assert.equal(
      signInMethodErrorKey(
        new GraphqlRequestError('x', 'TOO_MANY_REQUESTS', true),
      ),
      'settings.account.signIn.errors.tooManyAttempts',
    );
  });

  it('has a text for every reason and form error', () => {
    const { t } = testLocalizer();
    for (const reason of [
      ...SIGN_IN_METHOD_REASONS,
      'passwordMismatch',
      'tooManyAttempts',
      'failed',
    ]) {
      const key = `settings.account.signIn.errors.${reason}` as const;
      const translate = t as (k: string, v: Record<string, number>) => string;
      assert.notEqual(translate(key, { min: 10, max: 128 }), key);
    }
  });
});
