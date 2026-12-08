import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import {
  androidAppLinks,
  appleAppSiteAssociation,
  assetLinks,
  normalizeFingerprint,
  wellKnownResponse,
} from './well-known';

const FP = 'AB:'.repeat(31) + 'CD';

describe('appleAppSiteAssociation', () => {
  it('lists the apps and only the reset paths', () => {
    const doc = appleAppSiteAssociation(
      'DBLC2KXWY6.com.karlhub.finnitapp.beta, DBLC2KXWY6.com.karlhub.finnitapp.dev,',
    );
    assert.equal(doc.applinks.details.length, 1);
    const detail = doc.applinks.details[0]!;
    assert.deepEqual(detail.appIDs, [
      'DBLC2KXWY6.com.karlhub.finnitapp.beta',
      'DBLC2KXWY6.com.karlhub.finnitapp.dev',
    ]);
    assert.deepEqual(
      detail.components.map((c) => c['/']),
      [
        '/reset-password',
        '/reset-password/*',
        '/settings/privacy/reset',
        '/settings/privacy/reset/*',
      ],
    );
  });

  it('leaves out malformed ids and lists nothing without the variable', () => {
    assert.deepEqual(
      appleAppSiteAssociation('com.karlhub.finnitapp, bad').applinks.details,
      [],
    );
    assert.deepEqual(appleAppSiteAssociation(undefined).applinks.details, []);
  });
});

describe('assetLinks', () => {
  it('groups fingerprints by package', () => {
    const hex = 'ef'.repeat(32);
    assert.deepEqual(
      assetLinks(
        `com.karlhub.finnitapp:${FP},com.karlhub.finnitapp:${hex},com.karlhub.finnitapp.beta:${FP.toLowerCase()}`,
      ),
      [
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'com.karlhub.finnitapp',
            sha256_cert_fingerprints: [FP, 'EF:'.repeat(31) + 'EF'],
          },
        },
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'com.karlhub.finnitapp.beta',
            sha256_cert_fingerprints: [FP],
          },
        },
      ],
    );
  });

  it('skips pairs without a valid fingerprint or package', () => {
    assert.equal(androidAppLinks('com.x.y:AB:CD, :' + FP + ', nopkg').size, 0);
    assert.deepEqual(assetLinks(''), []);
  });

  it('normalizes fingerprints', () => {
    assert.equal(normalizeFingerprint(FP.toLowerCase()), FP);
    assert.equal(normalizeFingerprint('xyz'), null);
  });
});

describe('wellKnownResponse', () => {
  it('answers JSON with 200', async () => {
    const response = wellKnownResponse({ a: 1 });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/json');
    assert.deepEqual(await response.json(), { a: 1 });
  });
});
