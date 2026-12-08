import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { GraphqlRequestError } from '../graphql/request';
import {
  REQUEST_PASSWORD_RESET_MUTATION,
  RESET_PASSWORD_MUTATION,
  isLinkError,
  requestPasswordReset,
  resetErrorOf,
  resetPassword,
  resetRequestError,
  resetTokenOf,
  validateForgotEmail,
  validateResetPasswordForm,
} from './password-reset';

describe('validateForgotEmail', () => {
  it('accepts plausible emails only', () => {
    assert.equal(validateForgotEmail('ana@example.com'), null);
    assert.equal(validateForgotEmail(' ana@example.com '), null);
    for (const bad of ['', 'ana', 'ana@example', 'a b@c.d']) {
      assert.equal(validateForgotEmail(bad), 'invalidEmail', bad);
    }
  });
});

describe('validateResetPasswordForm', () => {
  it('accepts 10 to 128 characters that match', () => {
    const pw = 'x'.repeat(10);
    assert.equal(validateResetPasswordForm({ next: pw, confirm: pw }), null);
    const long = 'x'.repeat(128);
    assert.equal(
      validateResetPasswordForm({ next: long, confirm: long }),
      null,
    );
  });

  it('says which field is wrong', () => {
    assert.deepEqual(
      validateResetPasswordForm({ next: 'short', confirm: 'short' }),
      { field: 'next', error: 'passwordTooShort' },
    );
    assert.deepEqual(
      validateResetPasswordForm({ next: 'x'.repeat(129), confirm: '' }),
      { field: 'next', error: 'passwordTooLong' },
    );
    assert.deepEqual(
      validateResetPasswordForm({ next: 'x'.repeat(10), confirm: 'y' }),
      { field: 'confirm', error: 'passwordMismatch' },
    );
  });
});

describe('resetTokenOf', () => {
  it('reads the query value', () => {
    assert.equal(resetTokenOf('abc'), 'abc');
    assert.equal(resetTokenOf(['abc', 'x']), 'abc');
    assert.equal(resetTokenOf('  '), null);
    assert.equal(resetTokenOf(undefined), null);
  });
});

describe('reset errors', () => {
  it('maps the API reasons', () => {
    assert.equal(
      resetErrorOf('VALIDATION_ERROR', 'resetLinkInvalid'),
      'linkInvalid',
    );
    assert.equal(
      resetErrorOf('VALIDATION_ERROR', 'passwordTooShort'),
      'passwordTooShort',
    );
    assert.equal(resetErrorOf('VALIDATION_ERROR', undefined), 'linkInvalid');
    assert.equal(
      resetErrorOf('TOO_MANY_REQUESTS', undefined),
      'tooManyAttempts',
    );
    assert.equal(resetErrorOf('INTERNAL_ERROR', undefined), 'failed');
  });

  it('reads a GraphqlRequestError', () => {
    assert.equal(
      resetRequestError(
        new GraphqlRequestError(
          'x',
          'VALIDATION_ERROR',
          true,
          'resetLinkInvalid',
        ),
      ),
      'linkInvalid',
    );
    assert.equal(
      resetRequestError(new GraphqlRequestError('x', 'NETWORK_ERROR')),
      'unavailable',
    );
    assert.equal(resetRequestError(new Error('x')), 'failed');
  });

  it('knows which errors need a new link', () => {
    assert.equal(isLinkError('linkInvalid'), true);
    assert.equal(isLinkError('missingToken'), true);
    assert.equal(isLinkError('passwordMismatch'), false);
  });
});

describe('password reset runners', () => {
  it('sends the trimmed email, then the token with the password', async () => {
    const calls: unknown[][] = [];
    const run = (<T>(query: string, variables?: Record<string, unknown>) => {
      calls.push([query, variables]);
      return Promise.resolve({} as T);
    }) as Parameters<typeof resetPassword>[0];
    await requestPasswordReset(run, ' ana@example.com ');
    await resetPassword(run, 'tok', 'password123');
    assert.deepEqual(calls, [
      [
        REQUEST_PASSWORD_RESET_MUTATION,
        { input: { email: 'ana@example.com' } },
      ],
      [
        RESET_PASSWORD_MUTATION,
        { input: { token: 'tok', newPassword: 'password123' } },
      ],
    ]);
  });
});
