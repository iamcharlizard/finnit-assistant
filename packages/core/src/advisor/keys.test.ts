import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { testLocalizer } from '../i18n/testing';
import { ADVISOR_HELP_KEYS, ADVISOR_LABEL_KEYS } from './blocks-keys';
import { consentView, advisorGate } from './consent';
import { ADVISOR_TOOL_NAMES } from './events';
import { allQuestionKeys, questionBlockOf } from './questions';
import { suggestionsView } from './suggestions';
import { progressLabel, toolLabelKey } from './tool-labels';

type Tree = { [key: string]: string | Tree };
const lookup = (tree: Tree, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>((node, part) => (node as Tree | undefined)?.[part], tree);

describe('advisor message keys', () => {
  const keys = [
    ...ADVISOR_LABEL_KEYS,
    ...Object.values(ADVISOR_HELP_KEYS),
    ...ADVISOR_TOOL_NAMES.map(toolLabelKey),
    ...allQuestionKeys(),
  ];

  it('exist in Spanish and English', () => {
    for (const key of keys) {
      assert.equal(typeof lookup(es as Tree, key), 'string', `es: ${key}`);
      assert.equal(typeof lookup(en as Tree, key), 'string', `en: ${key}`);
    }
  });

  it('builds catalog question blocks', () => {
    const block = questionBlockOf('b1', 'cheaper_plan', { subject: 'Max' });
    assert.equal(block?.options.length, 3);
    assert.deepEqual(block?.prompt, {
      key: 'advisor.questions.cheaper_plan.prompt',
      values: { name: 'Max' },
    });
    const essentials = questionBlockOf('b2', 'essentials.household');
    assert.deepEqual(essentials?.options[0], {
      id: 'alone',
      label: {
        key: 'recurring.analytics.questionnaire.questions.household.options.alone',
      },
    });
    assert.equal(questionBlockOf('b3', 'made_up'), null);
  });

  it('builds the suggestions, consent and progress copy', () => {
    const t = testLocalizer('es');
    const suggestions = suggestionsView(t);
    assert.equal(suggestions.length, 7);
    assert.deepEqual(
      suggestions.find((s) => s.id === 'afford'),
      {
        id: 'afford',
        label: '¿Puedo comprar algo de $X?',
        text: '¿Puedo comprar algo de $',
        prefill: true,
      },
    );
    const consent = consentView(t);
    assert.equal(
      consent.disclaimer,
      'Información educativa, no asesoría financiera.',
    );
    assert.equal(consent.neverSends.length, 4);
    assert.equal(advisorGate(null), 'disabled');
    assert.equal(
      advisorGate({
        enabled: true,
        consented: false,
        aiAvailable: true,
      } as never),
      'consent',
    );
    assert.equal(
      progressLabel(
        {
          status: 'streaming',
          tools: [{ callId: '1', name: 'get_debts_overview' }],
        },
        t,
      ),
      'Revisando tus deudas…',
    );
    assert.equal(
      progressLabel({ status: 'sending', tools: [] }, t),
      'Pensando…',
    );
    assert.equal(progressLabel({ status: 'idle', tools: [] }, t), null);
  });
});
