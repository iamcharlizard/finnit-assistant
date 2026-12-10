import { strict as assert } from 'node:assert';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { testLocalizer } from '../i18n/testing';
import {
  GUIDE_KEYS,
  availableGuides,
  buildGuideView,
  guideCtas,
  guidePages,
  guideText,
  pageText,
  type BankSyncState,
  type GuideContext,
} from './guides';

const contexts: GuideContext[] = (
  ['on', 'off', 'unknown'] as BankSyncState[]
).flatMap((bankSync) =>
  [true, false].flatMap((advisor) =>
    [true, false].map((hasCreditCard) => ({
      bankSync,
      advisor,
      hasCreditCard,
    })),
  ),
);

const lookup = (messages: unknown, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      messages,
    );

describe('onboarding guides', () => {
  it('has 2 to 4 pages in every guide and every context', () => {
    for (const ctx of contexts) {
      for (const guide of GUIDE_KEYS) {
        const count = guidePages(guide, ctx).length;
        assert.ok(
          count >= 2 && count <= 4,
          `${guide} has ${count} pages with ${JSON.stringify(ctx)}`,
        );
      }
    }
  });

  it('only talks about connecting a bank when bank sync is on', () => {
    const bankPages = (bankSync: BankSyncState) =>
      GUIDE_KEYS.flatMap((g) =>
        guidePages(g, { bankSync, advisor: true, hasCreditCard: true })
          .filter((p) => /bank/i.test(p.id))
          .map((p) => `${g}.${p.id}`),
      );
    assert.deepEqual(bankPages('off'), []);
    assert.deepEqual(bankPages('unknown'), []);
    assert.deepEqual(bankPages('on'), [
      'accounts.bank',
      'movements.bank',
      'settings.banks',
    ]);
  });

  it('offers the advisor only with its flag', () => {
    const keys = (advisor: boolean) =>
      availableGuides({ bankSync: 'off', advisor, hasCreditCard: false }).map(
        (g) => g.key,
      );
    assert.ok(keys(true).includes('advisor'));
    assert.ok(!keys(false).includes('advisor'));
    assert.equal(keys(false).length, GUIDE_KEYS.length - 1);
  });

  it('offers the installment purchase shortcut only with a credit card', () => {
    assert.equal(
      guideCtas('debts', {
        bankSync: 'on',
        advisor: false,
        hasCreditCard: false,
      }).secondary,
      null,
    );
    assert.equal(
      guideCtas('debts', {
        bankSync: 'on',
        advisor: false,
        hasCreditCard: true,
      }).secondary?.href,
      '/new-debt?kind=card_installments',
    );
    assert.equal(
      guideCtas('categories', {
        bankSync: 'off',
        advisor: false,
        hasCreditCard: false,
      }).secondary?.href,
      '/settings/aliases',
    );
  });

  it('has every text in both languages', () => {
    const keys = GUIDE_KEYS.flatMap((g) => {
      const { title, summary } = guideText(g);
      const pages = contexts
        .flatMap((ctx) => guidePages(g, ctx))
        .flatMap((p) => Object.values(pageText(g, p.id)));
      const ctas = contexts.flatMap((ctx) => {
        const { primary, secondary } = guideCtas(g, ctx);
        return [primary.labelKey, ...(secondary ? [secondary.labelKey] : [])];
      });
      return [title, summary, ...pages, ...ctas];
    });
    for (const key of new Set(keys)) {
      assert.equal(typeof lookup(es, key), 'string', `es: ${key}`);
      assert.equal(typeof lookup(en, key), 'string', `en: ${key}`);
    }
  });

  it('builds a translated guide for the pager', () => {
    const view = buildGuideView(
      'accounts',
      { bankSync: 'off', advisor: false, hasCreditCard: false },
      testLocalizer().t,
    );
    assert.equal(view.title, 'Tus cuentas');
    assert.deepEqual(
      view.pages.map((p) => p.id),
      ['types', 'cards', 'msi'],
    );
    assert.deepEqual(view.primary, {
      href: '/accounts?add=1',
      label: 'Agregar una cuenta',
    });
  });

  it('points every CTA at a route of the mobile app', () => {
    const app = join(
      dirname(fileURLToPath(import.meta.url)),
      '../../../../apps/finnit-app/app',
    );
    if (!existsSync(app)) return;
    const routes = new Set<string>();
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (
          name.endsWith('.tsx') &&
          !name.startsWith('_') &&
          !name.startsWith('+')
        ) {
          const route = relative(app, full)
            .replace(/\.tsx$/, '')
            .split('/')
            .filter((part) => !/^\(.*\)$/.test(part))
            .join('/')
            .replace(/(^|\/)index$/, '');
          routes.add(`/${route}`);
        }
      }
    };
    walk(app);
    const hrefs = contexts.flatMap((ctx) =>
      GUIDE_KEYS.flatMap((g) => {
        const { primary, secondary } = guideCtas(g, ctx);
        return [primary.href, ...(secondary ? [secondary.href] : [])];
      }),
    );
    for (const href of new Set(hrefs)) {
      const [path] = href.split('?');
      assert.ok(routes.has(path!), `${href} is not an app route`);
    }
  });
});
