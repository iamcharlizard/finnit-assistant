import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  appInfoView,
  shortUpdateId,
  type RunningApp,
} from '@finnit/core/app-info/view';
import { testLocalizer } from '@finnit/core/i18n/testing';

const STORE: RunningApp = {
  version: '1.1.0',
  build: '12',
  variant: 'production',
  development: false,
  updatesEnabled: true,
  embedded: false,
  updateId: '3F2A1C9B-1111-4222-8333-444455556666',
  // 5 Dec in Mexico City (02:00 UTC on the 6th is 20:00 on the 5th).
  updateCreatedAt: new Date('2026-12-06T02:00:00Z'),
  channel: 'production',
};

describe('shortUpdateId', () => {
  it('keeps the first characters, lowercase, without dashes', () => {
    assert.equal(shortUpdateId('3F2A-1C9B-00'), '3f2a1c');
    assert.equal(shortUpdateId('abcdef123456', 8), 'abcdef12');
  });
});

describe('appInfoView', () => {
  it('shows the version, the build and a downloaded update', () => {
    assert.deepEqual(appInfoView(STORE, testLocalizer('es')), {
      version: 'Finnit 1.1.0 (12)',
      update: 'Actualización 3f2a1c · 5 dic',
    });
    assert.equal(
      appInfoView(STORE, testLocalizer('en')).update,
      'Update 3f2a1c · Dec 5',
    );
  });

  it('names a channel other than production', () => {
    const view = appInfoView(
      { ...STORE, channel: 'testflight' },
      testLocalizer('es'),
    );
    assert.equal(view.update, 'Actualización 3f2a1c · 5 dic · testflight');
  });

  it('says when the bundle inside the app is running', () => {
    const view = appInfoView(
      { ...STORE, embedded: true, updateId: null, updateCreatedAt: null },
      testLocalizer('es'),
    );
    assert.equal(view.update, 'Actualización incluida en la app');
  });

  it('tells local builds and development apart', () => {
    const es = testLocalizer('es');
    assert.equal(
      appInfoView({ ...STORE, variant: 'beta', updatesEnabled: false }, es)
        .update,
      'Finnit Beta · compilación local',
    );
    assert.equal(
      appInfoView({ ...STORE, variant: 'development', development: true }, es)
        .update,
      'Finnit Dev · desarrollo',
    );
    // The production variant served by Metro (`pnpm start --variant production`).
    assert.equal(
      appInfoView({ ...STORE, development: true }, es).update,
      'Finnit · desarrollo',
    );
    assert.equal(
      appInfoView({ ...STORE, updatesEnabled: false }, testLocalizer('en'))
        .update,
      'Finnit · local build',
    );
  });

  it('copes with a missing version or build', () => {
    const es = testLocalizer('es');
    assert.equal(
      appInfoView({ ...STORE, build: null }, es).version,
      'Finnit 1.1.0',
    );
    assert.equal(
      appInfoView({ ...STORE, version: null, build: null }, es).version,
      'Finnit —',
    );
  });
});
