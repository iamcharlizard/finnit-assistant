import { dofPublication, parseBanxicoSeries } from './banxico';
import {
  ExchangeRateUnavailableError,
  ExchangeRatesService,
} from './exchange-rates.service';

const answer = {
  bmx: {
    series: [
      {
        idSerie: 'SF60653',
        datos: [
          { fecha: '18/12/2026', dato: '17.8452' },
          { fecha: '19/12/2026', dato: 'N/E' },
        ],
      },
      {
        idSerie: 'SF43718',
        datos: [{ fecha: '17/12/2026', dato: '17.9001' }],
      },
    ],
  },
};

describe('parseBanxicoSeries', () => {
  it('reads dates and rates, skipping days without a figure', () => {
    expect(parseBanxicoSeries(answer)).toEqual([
      { series: 'SF60653', date: '2026-12-18', rate: 17.8452 },
      { series: 'SF43718', date: '2026-12-17', rate: 17.9001 },
    ]);
    expect(parseBanxicoSeries(null)).toEqual([]);
    expect(parseBanxicoSeries({ bmx: { series: [{ datos: [] }] } })).toEqual(
      [],
    );
  });
});

describe('dofPublication', () => {
  it('dates a DOF rate the day before Banxico first files it', () => {
    expect(
      dofPublication([
        { date: '2026-12-14', rate: 19.8703 },
        { date: '2026-12-13', rate: 19.8703 },
        { date: '2026-12-12', rate: 19.8703 },
        { date: '2026-12-11', rate: 19.759 },
      ]),
    ).toEqual({ date: '2026-12-11', rate: 19.8703 });
    expect(dofPublication([])).toBeNull();
  });
});

describe('ExchangeRatesService', () => {
  const env = { ...process.env };
  let fetchMock: jest.Mock;

  function setup(rows: { date: Date; rate: number }[] = []) {
    const stored = [...rows];
    const prisma = {
      exchangeRate: {
        findMany: jest.fn(
          ({ where, take }: { where: { date: { lte: Date } }; take: number }) =>
            stored
              .filter((r) => r.date <= where.date.lte)
              .sort((a, b) => b.date.getTime() - a.date.getTime())
              .slice(0, take),
        ),
        upsert: jest.fn(
          ({ create }: { create: { date: Date; rate: number } }) => {
            stored.push({ date: create.date, rate: create.rate });
          },
        ),
      },
    };
    return {
      prisma,
      service: new ExchangeRatesService(prisma as never),
    };
  }

  beforeEach(() => {
    process.env.BANXICO_TOKEN = 'token-1';
    delete process.env.BANXICO_API_URL;
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(answer),
    });
    global.fetch = fetchMock;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  // SF60653 as Banxico answered it in December 2026: Friday 18's DOF
  // (19.9257, FIX of the 17th) is filed from Saturday 19.
  const settlement: [string, number][] = [
    ['2026-12-15', 19.9222],
    ['2026-12-16', 19.8735],
    ['2026-12-17', 19.8737],
    ['2026-12-18', 19.966],
    ['2026-12-19', 19.9257],
    ['2026-12-20', 19.9257],
    ['2026-12-21', 19.9257],
  ];
  const settlementRows = settlement.map(([d, rate]) => ({
    date: new Date(`${d}T00:00:00Z`),
    rate,
  }));

  it('gives the DOF published that day, or the last one, without calling Banxico', async () => {
    const { service } = setup(settlementRows);
    const friday = {
      kind: 'dof',
      series: 'SF60653',
      currency: 'USD',
      date: '2026-12-18',
      rate: 19.9257,
    };
    await expect(service.rateOn('dof', '2026-12-18')).resolves.toEqual(friday);
    // Weekend: Friday's publication is still the last one.
    await expect(service.rateOn('dof', '2026-12-20')).resolves.toEqual(friday);
    await expect(service.rateOn('dof', '2026-12-17')).resolves.toMatchObject({
      date: '2026-12-17',
      rate: 19.966,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives the FIX determined on or before the day', async () => {
    const { service } = setup([
      { date: new Date('2026-12-18T00:00:00Z'), rate: 20.0927 },
    ]);
    await expect(service.rateOn('fix', '2026-12-19')).resolves.toMatchObject({
      series: 'SF43718',
      date: '2026-12-18',
      rate: 20.0927,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches the days before a date it lacks, with the token in a header', async () => {
    const { service, prisma } = setup();
    const found = await service.rateOn('dof', '2026-12-19');
    expect(found).toMatchObject({ date: '2026-12-17', rate: 17.8452 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://www.banxico.org.mx/SieAPIRest/service/v1/series/SF60653,SF43718/datos/2026-12-09/2026-12-20',
    );
    expect(init.headers).toMatchObject({ 'Bmx-Token': 'token-1' });
    expect(prisma.exchangeRate.upsert).toHaveBeenCalledTimes(2);
  });

  it('answers null when Banxico fails and nothing is stored', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });
    const { service } = setup();
    await expect(service.rateOn('fix', '2026-12-19')).resolves.toBeNull();
  });

  it('never calls Banxico without a token', async () => {
    delete process.env.BANXICO_TOKEN;
    const { service } = setup();
    expect(service.configured()).toBe(false);
    await expect(service.rateOn('dof', '2026-12-19')).resolves.toBeNull();
    await expect(service.refresh('2026-12-01', '2026-12-19')).rejects.toThrow(
      ExchangeRateUnavailableError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
