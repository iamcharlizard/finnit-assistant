/**
 * Banco de México's SIE API (https://www.banxico.org.mx/SieAPIRest):
 * the series ids we read and how its answers are parsed. Pure.
 */

/** pesos per US dollar: kind → Banxico series id. */
export const EXCHANGE_SERIES = {
  /**
   * "Para solventar obligaciones… Fecha de liquidación": the DOF rate filed
   * under the days it applies, every calendar day from the business day
   * after the DOF publishes it (see `dofPublication`).
   */
  dof: 'SF60653',
  /** "… Fecha de determinación (FIX)". */
  fix: 'SF43718',
} as const;
export type RateKind = keyof typeof EXCHANGE_SERIES;
export const RATE_KINDS = Object.keys(EXCHANGE_SERIES) as RateKind[];

export const BANXICO_DEFAULT_URL =
  'https://www.banxico.org.mx/SieAPIRest/service/v1';

export interface ParsedRate {
  series: string;
  /** `YYYY-MM-DD`. */
  date: string;
  rate: number;
}

interface BanxicoAnswer {
  bmx?: {
    series?: {
      idSerie?: string;
      datos?: { fecha?: string; dato?: string }[];
    }[];
  };
}

/** `dd/mm/yyyy` → `yyyy-mm-dd`; null when it isn't one. */
function isoDay(fecha: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(fecha?.trim() ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/**
 * The rates in an answer of `/series/{ids}/datos/{from}/{to}`. Days without
 * a figure ("N/E") and anything that isn't a positive number are skipped.
 */
export function parseBanxicoSeries(body: unknown): ParsedRate[] {
  const series = (body as BanxicoAnswer | null)?.bmx?.series ?? [];
  const out: ParsedRate[] = [];
  for (const s of series) {
    if (!s.idSerie) continue;
    for (const d of s.datos ?? []) {
      const date = isoDay(d.fecha);
      const rate = Number((d.dato ?? '').replace(/,/g, ''));
      if (!date || !Number.isFinite(rate) || rate <= 0) continue;
      out.push({ series: s.idSerie, date, rate });
    }
  }
  return out;
}

/** How many settlement days are read back to find when a DOF rate began. */
export const DOF_LOOKBACK = 15;

/**
 * The DOF publication in force on a day, from `SF60653` figures on or before
 * the next day, newest first. Banxico files a DOF rate under every calendar
 * day from the one after its publication, so the run of equal figures at the
 * top began the day after it was published. Null without figures.
 */
export function dofPublication(
  newestFirst: { date: string; rate: number }[],
): { date: string; rate: number } | null {
  const top = newestFirst[0];
  if (!top) return null;
  let first = top.date;
  for (const row of newestFirst.slice(1)) {
    if (row.rate !== top.rate) break;
    first = row.date;
  }
  const day = new Date(`${first}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return { date: day.toISOString().slice(0, 10), rate: top.rate };
}
