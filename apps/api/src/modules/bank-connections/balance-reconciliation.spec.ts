import {
  bankHasNewBalance,
  mismatchTexts,
  reconcileBalance,
} from './balance-reconciliation';

describe('balance reconciliation', () => {
  it('nothing open when the recorded movements explain the bank', () => {
    expect(
      reconcileBalance({
        bankBalance: 800,
        reconciledBalance: 1000,
        recordedSince: -200,
        openDifference: 0,
      }),
    ).toEqual({ expected: 800, openDifference: 0 });
  });

  it('keeps what is missing as the open difference', () => {
    // A 150 charge the bank has but nobody recorded.
    expect(
      reconcileBalance({
        bankBalance: 650,
        reconciledBalance: 1000,
        recordedSince: -200,
        openDifference: 0,
      }).openDifference,
    ).toBe(-150);
  });

  it('closes the difference once the missing movement is recorded', () => {
    expect(
      reconcileBalance({
        bankBalance: 650,
        reconciledBalance: 650,
        recordedSince: -150, // recorded later, dated earlier
        openDifference: -150,
      }).openDifference,
    ).toBe(0);
  });

  it('grows or shrinks with what happens in between, ignoring cents', () => {
    expect(
      reconcileBalance({
        bankBalance: 600,
        reconciledBalance: 650,
        recordedSince: 0,
        openDifference: -150,
      }).openDifference,
    ).toBe(-200);
    expect(
      reconcileBalance({
        bankBalance: 100.4,
        reconciledBalance: 100,
        recordedSince: 0,
        openDifference: 0,
      }).openDifference,
    ).toBe(0);
  });

  it('writes the notification in the user language', () => {
    const es = mismatchTexts('es', {
      account: 'Mi Cuenta',
      difference: -1500,
      currency: 'MXN',
    });
    expect(es.title).toBe('Mi Cuenta: el saldo no coincide con el banco');
    expect(es.message).toContain('1,500.00 MXN menos');
    expect(es.adjustment).toBe('Diferencia con el banco');
    expect(
      mismatchTexts('en', { account: 'A', difference: 20, currency: 'USD' })
        .message,
    ).toContain('20.00 USD more');
  });
});

describe('bankHasNewBalance', () => {
  const at = (iso: string) => new Date(iso);

  it('reconciles when Syncfy reached the bank after the last reconciliation', () => {
    expect(
      bankHasNewBalance({
        authorized: true,
        bankRefreshedAt: at('2026-12-01T13:05:00Z'),
        reconciledAt: at('2026-11-30T21:00:00Z'),
      }),
    ).toBe(true);
  });

  it('skips an old balance: no refresh since the last reconciliation', () => {
    expect(
      bankHasNewBalance({
        authorized: true,
        bankRefreshedAt: at('2026-11-26T13:05:00Z'),
        reconciledAt: at('2026-11-26T21:00:00Z'),
      }),
    ).toBe(false);
  });

  it('skips when Syncfy can no longer log in to the bank', () => {
    expect(
      bankHasNewBalance({
        authorized: false,
        bankRefreshedAt: at('2026-12-01T13:05:00Z'),
        reconciledAt: at('2026-11-30T21:00:00Z'),
      }),
    ).toBe(false);
  });

  it('as before for the first reconciliation or an unknown refresh', () => {
    expect(
      bankHasNewBalance({
        authorized: true,
        bankRefreshedAt: null,
        reconciledAt: at('2026-11-30T21:00:00Z'),
      }),
    ).toBe(true);
    expect(
      bankHasNewBalance({
        authorized: true,
        bankRefreshedAt: at('2026-11-30T21:00:00Z'),
        reconciledAt: null,
      }),
    ).toBe(true);
  });
});
