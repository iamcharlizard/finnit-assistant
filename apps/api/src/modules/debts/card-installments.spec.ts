import {
  billedInstallments,
  defaultSchedule,
  moveInstallment,
  creditUsage,
  onCutoffs,
  scheduleError,
  cycleInstallments,
  fitsInstallment,
  fitsPurchase,
  fitsReversal,
  pickReversals,
  firstInstallmentDay,
  installmentDays,
  planInstallments,
  type InstallmentPlan,
} from './card-installments';

const terms = { statementDay: 7, paymentDueDay: 27 };

describe('card purchases in installments', () => {
  it('bills the first installment on the cut-off of the cycle of the purchase', () => {
    expect(firstInstallmentDay('2026-10-20', terms)).toBe('2026-11-07');
    expect(firstInstallmentDay('2026-11-07', terms)).toBe('2026-11-07');
    expect(firstInstallmentDay('2026-11-08', terms)).toBe('2026-12-07');
  });

  it('bills one installment per cut-off, clamped to short months', () => {
    expect(
      installmentDays('2026-12-20', 4, { statementDay: 31, paymentDueDay: 20 }),
    ).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('without terms, bills a month after the purchase and monthly', () => {
    expect(installmentDays('2026-01-31', 3, null)).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('counts the installments already billed', () => {
    expect(billedInstallments('2026-06-10', 12, terms, '2026-11-09')).toBe(5);
    expect(billedInstallments('2026-06-10', 3, terms, '2026-11-09')).toBe(3);
    expect(billedInstallments('2026-11-08', 3, terms, '2026-11-09')).toBe(0);
  });

  it('splits the total so the last installment takes the cents left', () => {
    const plan: InstallmentPlan = {
      debtId: 'd',
      name: 'Laptop',
      purchaseDay: '2026-10-20',
      count: 3,
      totalToRepay: 1000,
      installmentAmount: 333.33,
      purchaseChargedOn: null,
    };
    expect(planInstallments(plan, terms).map((i) => i.amount)).toEqual([
      333.33, 333.33, 333.34,
    ]);
  });

  it("splits a cycle's installments and those still to bill", () => {
    const plans: InstallmentPlan[] = [
      {
        debtId: 'in-balance',
        name: 'Laptop',
        purchaseDay: '2026-10-20',
        count: 6,
        totalToRepay: 6000,
        installmentAmount: 1000,
        purchaseChargedOn: '2026-10-20',
      },
      {
        debtId: 'monthly',
        name: 'Phone',
        purchaseDay: '2026-08-10',
        count: 3,
        totalToRepay: 900,
        installmentAmount: 300,
        purchaseChargedOn: null,
      },
    ];
    const cycle = { periodStart: '2026-10-08', statementDate: '2026-11-07' };
    const out = cycleInstallments(plans, terms, cycle);
    expect(out.inCycle).toBe(1300);
    expect(out.balance).toBe(5000);
    expect(out.deferred).toBe(5000);
    expect([...out.inBalance]).toEqual(['in-balance']);
    expect(out.rows).toEqual([
      expect.objectContaining({ debtId: 'in-balance', number: 1, total: 6 }),
      expect.objectContaining({ debtId: 'monthly', number: 3, left: 0 }),
    ]);

    // Before the purchase's charge, nothing is deferred.
    const before = cycleInstallments(plans, terms, {
      periodStart: '2026-09-08',
      statementDate: '2026-10-07',
    });
    expect(before.deferred).toBe(0);
    expect(before.inCycle).toBe(300);
  });

  describe('a purchase the bank reversed when it moved to installments', () => {
    // 5,098 in 3 installments, bought on 20 oct; cut-offs on the 7th.
    const plan = (reversedOn: string | null): InstallmentPlan => ({
      debtId: 'gift',
      name: 'Regalo mamá',
      purchaseDay: '2026-10-20',
      count: 3,
      totalToRepay: 5098,
      installmentAmount: 1699.33,
      purchaseChargedOn: '2026-10-20',
      purchaseReversedOn: reversedOn,
    });
    const cycle = { periodStart: '2026-10-08', statementDate: '2026-11-07' };

    it('reversed before the cut-off: billed month by month, nothing deferred', () => {
      const out = cycleInstallments([plan('2026-10-25')], terms, cycle);
      expect(out.inBalance.size).toBe(0);
      expect(out.deferred).toBe(0);
      expect(out.inCycle).toBe(1699.33);
      expect(out.balance).toBe(3398.67);
    });

    it('reversed on the cut-off day counts as before it', () => {
      const out = cycleInstallments([plan('2026-11-07')], terms, cycle);
      expect(out.deferred).toBe(0);
    });

    it('reversed after the cut-off: the whole purchase was in that balance', () => {
      const out = cycleInstallments([plan('2026-11-10')], terms, cycle);
      expect([...out.inBalance]).toEqual(['gift']);
      expect(out.deferred).toBe(3398.67);
      // The next cut-off comes after the reversal: month by month.
      const next = cycleInstallments([plan('2026-11-10')], terms, {
        periodStart: '2026-11-08',
        statementDate: '2026-12-07',
      });
      expect(next.deferred).toBe(0);
      expect(next.inCycle).toBe(1699.33);
    });

    it('recognizes the reversal: same amount to the cent, up to 10 days after', () => {
      const purchase = { amount: 5098, day: '2026-10-20' };
      expect(fitsReversal({ amount: 5098, day: '2026-10-20' }, purchase)).toBe(
        true,
      );
      expect(
        fitsReversal({ amount: 5098.01, day: '2026-10-30' }, purchase),
      ).toBe(true);
      expect(fitsReversal({ amount: 5098, day: '2026-10-31' }, purchase)).toBe(
        false,
      );
      expect(fitsReversal({ amount: 5098, day: '2026-10-19' }, purchase)).toBe(
        false,
      );
      expect(
        fitsReversal({ amount: 5098.05, day: '2026-10-22' }, purchase),
      ).toBe(false);
      expect(fitsReversal({ amount: 5000, day: '2026-10-22' }, purchase)).toBe(
        false,
      );
    });

    it('pairs credits and plans only when unambiguous', () => {
      const plans = [
        { debtId: 'a', amount: 5098, day: '2026-10-20' },
        { debtId: 'b', amount: 1200, day: '2026-10-21' },
        { debtId: 'c', amount: 1200, day: '2026-10-22' },
        { debtId: 'd', amount: 800, day: '2026-10-01' },
      ];
      const credits = [
        { id: 'x', amount: 5098, day: '2026-10-25' },
        // Fits both b and c: left alone.
        { id: 'y', amount: 1200, day: '2026-10-24' },
        // Two credits fit d: left alone.
        { id: 'z1', amount: 800, day: '2026-10-02' },
        { id: 'z2', amount: 800, day: '2026-10-05' },
      ];
      expect([...pickReversals(credits, plans)]).toEqual([['a', 'x']]);
    });
  });

  it('recognizes the whole purchase and an installment by amount and date', () => {
    const plan = { principal: 6000, purchaseDay: '2026-10-20' };
    expect(fitsPurchase({ amount: 6000, day: '2026-10-22' }, plan)).toBe(true);
    expect(fitsPurchase({ amount: 6000, day: '2026-10-30' }, plan)).toBe(false);
    expect(fitsPurchase({ amount: 5000, day: '2026-10-20' }, plan)).toBe(false);
    const target = { amount: 1000, day: '2026-11-07' };
    expect(fitsInstallment({ amount: 1050, day: '2026-11-10' }, target)).toBe(
      true,
    );
    expect(fitsInstallment({ amount: 1300, day: '2026-11-07' }, target)).toBe(
      false,
    );
  });

  it('starts with equal installments on the cut-offs, the last with the cents left', () => {
    expect(defaultSchedule('2026-10-07', 3, terms, 998, 332.66)).toEqual([
      { day: '2026-10-07', amount: 332.66 },
      { day: '2026-11-07', amount: 332.66 },
      { day: '2026-12-07', amount: 332.68 },
    ]);
  });

  it('moves one installment, or the next ones to the same day', () => {
    const days = ['2026-10-16', '2026-11-16', '2026-12-16', '2027-01-16'];
    expect(moveInstallment(days, 0, '2026-10-07', false)).toEqual([
      '2026-10-07',
      '2026-11-16',
      '2026-12-16',
      '2027-01-16',
    ]);
    expect(moveInstallment(days, 1, '2026-11-30', true)).toEqual([
      '2026-10-16',
      '2026-11-30',
      '2026-12-30',
      '2027-01-30',
    ]);
    expect(moveInstallment(days, 2, '2027-01-31', true)).toEqual([
      '2026-10-16',
      '2026-11-16',
      '2027-01-31',
      '2027-02-28',
    ]);
  });

  it('with the card terms, moves to the cut-off that bills the day', () => {
    const terms = { statementDay: 16, paymentDueDay: 9 };
    const days = ['2026-11-16', '2026-12-16', '2027-01-16'];
    // The payment due date of the 16 nov cut-off is that cut-off.
    expect(moveInstallment(days, 0, '2026-12-09', true, terms)).toEqual(days);
    // Any other day goes to its cycle's cut-off; the next follow it.
    expect(moveInstallment(days, 0, '2026-12-01', true, terms)).toEqual([
      '2026-12-16',
      '2027-01-16',
      '2027-02-16',
    ]);
    expect(
      onCutoffs(
        [
          { day: '2026-12-09', amount: 1 },
          { day: '2027-01-09', amount: 1 },
        ],
        terms,
      ),
    ).toEqual([
      { day: '2026-11-16', amount: 1 },
      { day: '2026-12-16', amount: 1 },
    ]);
  });

  it('keeps the days in order after the purchase and the amounts above 0', () => {
    const ok = [
      { day: '2026-10-07', amount: 500 },
      { day: '2026-10-17', amount: 500 },
    ];
    expect(scheduleError(ok, '2026-10-07')).toBeNull();
    expect(scheduleError(ok, '2026-10-08')).toBe('dates');
    expect(scheduleError([ok[1], ok[0]], '2026-10-01')).toBe('dates');
    expect(scheduleError([{ ...ok[0], amount: 0 }], '2026-10-01')).toBe(
      'amounts',
    );
  });

  it('splits what the card owes into one-off and installments', () => {
    // 5,098 at 3 months, charged whole, 2 installments to come; 1,000 of
    // other spending; a plan billed month by month with 600 to come.
    expect(
      creditUsage(6098, [
        { charged: true, remaining: 3398.67 },
        { charged: false, remaining: 600 },
      ]),
    ).toEqual({
      used: 6098,
      installments: 3398.67,
      oneOff: 2699.33,
      outside: 600,
    });
    // Paid down below the installments to come: never negative.
    expect(creditUsage(1000, [{ charged: true, remaining: 3000 }])).toEqual({
      used: 1000,
      installments: 1000,
      oneOff: 0,
      outside: 0,
    });
    expect(creditUsage(-50, []).used).toBe(0);
  });
});
