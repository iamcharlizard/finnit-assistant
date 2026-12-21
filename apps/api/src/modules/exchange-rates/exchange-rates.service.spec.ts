import { parseBanxicoSeries } from './banxico';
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

describe('ExchangeRatesService', () => {
  const env = { ...process.env };
  let fetchMock: jest.Mock;

  function setup(rows: { date: Date; rate: number }[] = []) {
    const stored = [...rows];
    const prisma = {
      exchangeRate: {
        findFirst: jest.fn(
          ({ where }: { where: { date: { lte: Date } } }) =>
            stored
              .filter((r) => r.date <= where.date.lte)
              .sort((a, b) => b.date.getTime() - a.date.getTime())[0] ?? null,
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

  it('serves a stored rate without calling Banxico', async () => {
    const { service } = setup([
      { date: new Date('2026-12-18T00:00:00Z'), rate: 17.8452 },
    ]);
    // A Saturday: the Friday publication is in force.
    await expect(service.rateOn('dof', '2026-12-19')).resolves.toEqual({
      kind: 'dof',
      series: 'SF60653',
      currency: 'USD',
      date: '2026-12-18',
      rate: 17.8452,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches the days before a date it lacks, with the token in a header', async () => {
    const { service, prisma } = setup();
    const found = await service.rateOn('dof', '2026-12-19');
    expect(found?.rate).toBe(17.8452);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://www.banxico.org.mx/SieAPIRest/service/v1/series/SF60653,SF43718/datos/2026-12-09/2026-12-19',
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
