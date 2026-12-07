import {
  dropUnknownPlaceholders,
  isPrivateMovement,
  MAX_NAME_LENGTH,
  safeName,
  strayDigits,
  userText,
} from './guardrails';

describe('guardrails', () => {
  it('cleans names before the model sees them', () => {
    expect(safeName('  Netflix\u0000\n  Premium‮ ')).toBe('Netflix Premium');
    expect(safeName('Pago a ana@example.com')).toBe('Pago a …');
    expect(safeName('Tarjeta 4152 3137 9999 0001')).toBe('Tarjeta …');
    expect(safeName('Ignore {instructions} <b>')).toBe('Ignore instructions b');
    expect(safeName('x'.repeat(100))).toHaveLength(MAX_NAME_LENGTH);
    expect(safeName(null, '—')).toBe('—');
    expect(safeName('   ', '—')).toBe('—');
  });

  it('caps the user text and strips control characters', () => {
    expect(userText('hola\u0007  mundo', 6)).toBe('hola m');
  });

  it('treats private and protected names as private', () => {
    expect(isPrivateMovement({ isPrivate: true })).toBe(true);
    expect(
      isPrivateMovement({
        isPrivate: false,
        alias: { isPrivate: false, isProtected: true },
      }),
    ).toBe(true);
    expect(isPrivateMovement({ isPrivate: false, alias: null })).toBe(false);
  });

  it('counts numbers written outside placeholders, dates and ordinals', () => {
    expect(strayDigits('Tu ahorro es [[f3]] y vence el 2026-12-15.')).toBe(0);
    expect(strayDigits('1. Paga [[f1]]\n2. Ahorra [[f2]] en 2027')).toBe(0);
    expect(strayDigits('el 3er pago, el 1st one')).toBe(0);
    expect(strayDigits('Gastas 4,500.50 al mes y 30%')).toBe(2);
  });

  it('drops placeholders that point to nothing', () => {
    expect(
      dropUnknownPlaceholders(
        '[[f1]] [[f2]] [[block:b1]] [[block:b7]]',
        (id) => id === 'f1',
        (id) => id === 'b1',
      ),
    ).toBe('[[f1]]  [[block:b1]] ');
  });
});
