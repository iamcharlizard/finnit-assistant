import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { checkSupportForm, supportValues } from './form';

const values = (over: Partial<Record<string, string>> = {}) =>
  supportValues(
    new Map(
      Object.entries({
        name: '  Ada   Lovelace ',
        email: ' Ada@Example.com ',
        topic: 'banks',
        message: '  My bank does not sync. ',
        ...over,
      }),
    ),
  );

describe('support form', () => {
  it('trims the fields and lowercases the email', () => {
    assert.deepEqual(checkSupportForm(values()), {
      ok: true,
      input: {
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        topic: 'banks',
        message: 'My bank does not sync.',
      },
    });
  });

  it('reads missing fields as empty', () => {
    assert.deepEqual(supportValues(new Map()), {
      name: '',
      email: '',
      topic: '',
      message: '',
    });
  });

  it('says what is wrong with each field', () => {
    assert.deepEqual(
      checkSupportForm(
        values({ name: ' ', email: 'nope', topic: 'refunds', message: '' }),
      ),
      {
        ok: false,
        fields: {
          name: 'required',
          email: 'invalid',
          topic: 'required',
          message: 'required',
        },
      },
    );
  });

  it('caps the name and the message', () => {
    const result = checkSupportForm(
      values({ name: 'a'.repeat(121), message: 'b'.repeat(4001) }),
    );
    assert.deepEqual(result, {
      ok: false,
      fields: { name: 'tooLong', message: 'tooLong' },
    });
  });
});
