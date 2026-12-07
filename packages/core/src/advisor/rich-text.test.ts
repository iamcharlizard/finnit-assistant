import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { testLocalizer } from '../i18n/testing';
import type { AdvisorBlock, AdvisorFacts } from './blocks';
import type { AdvisorFormatContext } from './format';
import { parseRichText, richPlainText, trimPartial } from './rich-text';

const format: AdvisorFormatContext = {
  localizer: testLocalizer('es'),
  hideAmounts: false,
  privacyLocked: false,
  today: '2026-12-07',
};
const facts: AdvisorFacts = {
  f1: { kind: 'money', amount: 1250.5, currency: 'MXN' },
  f2: { kind: 'percent', value: 12.4 },
  f3: { kind: 'money', amount: 99, currency: 'MXN', private: true },
};
const kpis = (id: string): AdvisorBlock => ({ id, kind: 'kpis', items: [] });

describe('advisor rich text', () => {
  it('parses paragraphs, lists, bold and facts', () => {
    const nodes = parseRichText(
      'Ahorras **[[f2]] al mes**.\nOtra línea\n\n- Uno [[f1]]\n- Dos\n\nFin [[f9]]',
      { facts, format },
    );
    assert.deepEqual(nodes, [
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'Ahorras ' },
          {
            type: 'bold',
            children: [
              {
                type: 'fact',
                id: 'f2',
                text: '12.4%',
                masked: false,
                missing: false,
              },
              { type: 'text', text: ' al mes' },
            ],
          },
          { type: 'text', text: '.\nOtra línea' },
        ],
      },
      {
        type: 'list',
        items: [
          [
            { type: 'text', text: 'Uno ' },
            {
              type: 'fact',
              id: 'f1',
              text: '$1,250.50',
              masked: false,
              missing: false,
            },
          ],
          [{ type: 'text', text: 'Dos' }],
        ],
      },
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'Fin ' },
          { type: 'fact', id: 'f9', text: '—', masked: false, missing: true },
        ],
      },
    ]);
  });

  it('keeps links, HTML and headings as plain text', () => {
    const nodes = parseRichText('# Título\n<b>x</b> [a](http://x)', {
      facts,
      format,
    });
    assert.equal(richPlainText(nodes), '# Título\n<b>x</b> [a](http://x)');
  });

  it('places blocks and appends the unplaced ones in order', () => {
    const blocks = [kpis('b1'), kpis('b2'), kpis('b3')];
    const nodes = parseRichText('Antes [[block:b2]] después\n\n[[block:b9]]', {
      facts,
      format,
      blocks,
    });
    assert.deepEqual(
      nodes.map((n) => (n.type === 'block' ? n.id : n.type)),
      ['paragraph', 'b2', 'paragraph', 'b1', 'b3'],
    );
  });

  it('places a block only once', () => {
    const nodes = parseRichText('[[block:b1]] y [[block:b1]]', {
      facts,
      format,
      blocks: [kpis('b1')],
    });
    assert.equal(nodes.filter((n) => n.type === 'block').length, 1);
  });

  it('hides unfinished placeholders while streaming', () => {
    assert.equal(trimPartial('Tienes [[f'), 'Tienes ');
    assert.equal(trimPartial('Tienes [[f1]] y ['), 'Tienes [[f1]] y ');
    assert.equal(trimPartial('Tienes [[block:b'), 'Tienes ');
    const nodes = parseRichText('Ahorras [[f2', {
      facts,
      format,
      streaming: true,
    });
    assert.equal(richPlainText(nodes), 'Ahorras');
  });

  it('bolds an open ** to the end while streaming, literal otherwise', () => {
    const streaming = parseRichText('Es **import', {
      facts,
      format,
      streaming: true,
    });
    assert.deepEqual(streaming[0], {
      type: 'paragraph',
      children: [
        { type: 'text', text: 'Es ' },
        { type: 'bold', children: [{ type: 'text', text: 'import' }] },
      ],
    });
    const done = parseRichText('Es **import', { facts, format });
    assert.equal(richPlainText(done), 'Es **import');
  });

  it('masks amounts with "Ocultar montos" and private ones while locked', () => {
    const hidden = parseRichText('[[f1]] [[f2]]', {
      facts,
      format: { ...format, hideAmounts: true },
    });
    assert.equal(richPlainText(hidden), '$ •••• 12.4%');
    const locked = parseRichText('[[f1]] [[f3]]', {
      facts,
      format: { ...format, privacyLocked: true },
    });
    const children = locked[0]!.type === 'paragraph' ? locked[0]!.children : [];
    assert.deepEqual(
      children
        .filter((c) => c.type === 'fact')
        .map((c) => c.type === 'fact' && c.masked),
      [false, true],
    );
  });
});
