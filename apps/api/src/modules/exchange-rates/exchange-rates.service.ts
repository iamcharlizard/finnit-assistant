import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../services/prisma.service';
import { addDays, localToday } from '../../common/utils/local-date.util';
import {
  BANXICO_DEFAULT_URL,
  DOF_LOOKBACK,
  dofPublication,
  EXCHANGE_SERIES,
  RATE_KINDS,
  parseBanxicoSeries,
  type RateKind,
} from './banxico';

/** How long a Banxico call may take. */
export const BANXICO_TIMEOUT_MS = 15_000;
/** Days fetched by the scheduled refresh and on start. */
const REFRESH_DAYS = 10;
/**
 * A stored rate older than this many days before the asked date means the
 * days in between are probably missing (weekends and holidays have none,
 * so a few days are normal): ask Banxico for them once.
 */
const GAP_DAYS = 4;

/**
 * The rate in force on a day: for `dof`, the one the DOF published that day
 * or last before it; for `fix`, the latest determined on or before it.
 */
export interface ExchangeRateOn {
  kind: RateKind;
  series: string;
  currency: 'USD';
  /**
   * `YYYY-MM-DD` the DOF published it (`dof`) or Banxico determined it
   * (`fix`); may be before the asked day.
   */
  date: string;
  /** Pesos per dollar. */
  rate: number;
}

export class ExchangeRateUnavailableError extends Error {}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const dayDate = (key: string) => new Date(`${key}T00:00:00.000Z`);

/**
 * Official peso-dollar rates from Banco de México (DOF and FIX), stored in
 * `ExchangeRate`: refreshed on weekdays after they are published, and fetched
 * on demand for a day that isn't stored. Needs `BANXICO_TOKEN` (free, from
 * Banxico's SIE API page); without it only stored rates are served.
 */
@Injectable()
export class ExchangeRatesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ExchangeRatesService.name);

  constructor(private readonly prisma: PrismaService) {}

  configured(): boolean {
    return Boolean(process.env.BANXICO_TOKEN);
  }

  onApplicationBootstrap(): void {
    if (!this.configured() || process.env.NODE_ENV === 'test') return;
    void this.refreshRecent().catch((e: unknown) =>
      this.logger.warn(`Exchange rates not refreshed on start: ${String(e)}`),
    );
  }

  // FIX is determined around 12:00 and the DOF rate published with it.
  @Cron('20 13,19 * * 1-5', {
    name: 'exchange-rates',
    timeZone: 'America/Mexico_City',
  })
  async scheduledRefresh(): Promise<void> {
    if (!this.configured()) return;
    try {
      await this.refreshRecent();
    } catch (e) {
      this.logger.warn(`Exchange rates not refreshed: ${String(e)}`);
    }
  }

  refreshRecent(now = new Date()): Promise<number> {
    const today = localToday(undefined, now);
    // Tomorrow too: today's DOF publication is filed under it.
    return this.refresh(
      dayKey(addDays(today, -REFRESH_DAYS)),
      dayKey(addDays(today, 1)),
    );
  }

  /** Fetches both series between two days (`YYYY-MM-DD`) and stores them. */
  async refresh(from: string, to: string): Promise<number> {
    const token = process.env.BANXICO_TOKEN;
    if (!token) {
      throw new ExchangeRateUnavailableError('BANXICO_TOKEN is not set');
    }
    const base = (process.env.BANXICO_API_URL || BANXICO_DEFAULT_URL).replace(
      /\/+$/,
      '',
    );
    const ids = RATE_KINDS.map((k) => EXCHANGE_SERIES[k]).join(',');
    let response: Response;
    try {
      response = await fetch(`${base}/series/${ids}/datos/${from}/${to}`, {
        headers: { 'Bmx-Token': token, Accept: 'application/json' },
        signal: AbortSignal.timeout(BANXICO_TIMEOUT_MS),
      });
    } catch (e) {
      throw new ExchangeRateUnavailableError(
        `Banxico unreachable: ${String(e)}`,
      );
    }
    if (!response.ok) {
      throw new ExchangeRateUnavailableError(
        `Banxico answered ${response.status}`,
      );
    }
    const rates = parseBanxicoSeries(await response.json());
    for (const r of rates) {
      await this.prisma.exchangeRate.upsert({
        where: { series_date: { series: r.series, date: dayDate(r.date) } },
        create: {
          series: r.series,
          currency: 'USD',
          date: dayDate(r.date),
          rate: r.rate,
        },
        update: { rate: r.rate, fetchedAt: new Date() },
      });
    }
    return rates.length;
  }

  /**
   * The rate in force on `day` (`YYYY-MM-DD`), fetching the days before it
   * once when they look missing. Null when there is none.
   */
  async rateOn(kind: RateKind, day: string): Promise<ExchangeRateOn | null> {
    const series = EXCHANGE_SERIES[kind];
    // DOF figures are filed under the days they apply: the publication of
    // `day` is under the next one.
    const until = kind === 'dof' ? dayKey(addDays(dayDate(day), 1)) : day;
    const take = kind === 'dof' ? DOF_LOOKBACK : 1;
    let rows = await this.recent(series, until, take);
    const gap = dayKey(addDays(dayDate(until), -GAP_DAYS));
    if ((rows.length === 0 || rows[0].date < gap) && this.configured()) {
      try {
        await this.refresh(dayKey(addDays(dayDate(day), -REFRESH_DAYS)), until);
        rows = await this.recent(series, until, take);
      } catch (e) {
        this.logger.warn(`Exchange rate for ${day} not fetched: ${String(e)}`);
      }
    }
    const found = kind === 'dof' ? dofPublication(rows) : (rows[0] ?? null);
    if (!found) return null;
    return {
      kind,
      series,
      currency: 'USD',
      date: found.date,
      rate: found.rate,
    };
  }

  /** The series' figures on or before `until`, newest first. */
  private async recent(series: string, until: string, take: number) {
    const rows = await this.prisma.exchangeRate.findMany({
      where: { series, date: { lte: dayDate(until) } },
      orderBy: { date: 'desc' },
      take,
      select: { date: true, rate: true },
    });
    return rows.map((r) => ({ date: dayKey(r.date), rate: Number(r.rate) }));
  }
}
