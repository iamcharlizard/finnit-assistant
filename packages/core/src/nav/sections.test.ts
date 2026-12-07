import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { NAV_SECTIONS, visibleSections, type NavSection } from './sections';

const itemKeys = (sections: NavSection[]) =>
  sections.flatMap((s) => s.items.map((i) => i.key));

describe('visibleSections with feature flags', () => {
  it('hides the advisor without its flag, and its section with it', () => {
    const sections = visibleSections(false, NAV_SECTIONS, []);
    assert.ok(!itemKeys(sections).includes('advisor'));
    assert.ok(!sections.some((s) => s.key === 'advisor'));
  });

  it('shows the advisor next to Planning when the flag is on', () => {
    const keys = visibleSections(false, NAV_SECTIONS, ['advisor']).map(
      (s) => s.key,
    );
    assert.equal(keys[keys.indexOf('planning') + 1], 'advisor');
  });

  it('never shows the advisor to admins; they get Funciones', () => {
    const sections = visibleSections(true, NAV_SECTIONS, ['advisor']);
    assert.ok(!itemKeys(sections).includes('advisor'));
    const system = sections.find((s) => s.key === 'system');
    assert.deepEqual(
      system?.items.map((i) => i.href),
      [
        '/admin/settings/ai',
        '/admin/settings/banks',
        '/admin/settings/features',
      ],
    );
  });

  it('keeps the other entries of a section when one is hidden', () => {
    const mixed: NavSection = {
      key: 'planning',
      items: [
        { key: 'budgets', href: '/planning/budgets' },
        { key: 'advisor', href: '/advisor', feature: 'advisor' },
      ],
    };
    const [section] = visibleSections(false, [mixed], []);
    assert.deepEqual(
      section?.items.map((i) => i.key),
      ['budgets'],
    );
    // Untouched sections are returned as they are.
    const [same] = visibleSections(false, [mixed], ['advisor']);
    assert.equal(same, mixed);
  });
});
