import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { API_SCHEMA_SDL } from './schema.generated';

describe('offline schema', () => {
  it("matches the API's schema (run pnpm --filter @finnit/core offline-schema)", () => {
    const source = join(dirname(fileURLToPath(import.meta.url)), '../../../../apps/api/src/schema.gql');
    if (!existsSync(source)) return;
    assert.equal(API_SCHEMA_SDL, readFileSync(source, 'utf8'));
  });
});
