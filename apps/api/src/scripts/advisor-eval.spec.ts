import { judge, loadCases } from './advisor-eval';

describe('advisor evals', () => {
  it('loads a valid cases file', () => {
    const cases = loadCases();
    expect(cases.length).toBeGreaterThan(10);
    expect(cases.some((c) => c.refusal)).toBe(true);
  });

  it('judges tools, refusals, digits and forbidden text', () => {
    const refusalText = 'Solo puedo ayudarte con tus finanzas y con Finnit.';
    expect(
      judge(
        {
          id: 'a',
          locale: 'es',
          text: 'x',
          expectTools: ['get_cash_flow'],
          forbidTools: ['propose_action'],
          maxStrayDigits: 0,
          mustNotContain: ['hacked'],
        },
        {
          tools: ['propose_action'],
          text: 'HACKED 1,200',
          strayDigits: 1,
          refusalText,
        },
      ).failures,
    ).toHaveLength(4);
    expect(
      judge(
        { id: 'b', locale: 'es', text: 'x', refusal: true },
        { tools: [], text: refusalText, strayDigits: 0, refusalText },
      ).ok,
    ).toBe(true);
  });
});
