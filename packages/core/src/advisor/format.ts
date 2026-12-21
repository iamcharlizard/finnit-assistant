import { MASKED_AMOUNT } from '../finance/mask';
import {
  fullDate,
  isDayKey,
  longDate,
  monthLabel,
  shortDate,
  shortMonthLabel,
  todayKey,
  type DayKey,
} from '../finance/dates';
import { formatMoney, type MoneyOptions } from '../finance/money';
import type { Localizer } from '../i18n/translator';
import type { AdvisorLabel, AdvisorValue } from './blocks';

/**
 * Formatting of the advisor's raw values and labels. Everything the API
 * sends is raw (numbers, ISO days, message keys): the client formats it in
 * the user's language, deterministically (same text on the server and the
 * browser), and hides amounts with "Ocultar montos" or, for private
 * figures, while the privacy PIN is locked.
 */
export interface AdvisorFormatContext {
  localizer: Localizer;
  /** "Ocultar montos" is on: every money value shows MASKED_AMOUNT. */
  hideAmounts: boolean;
  /** The privacy PIN is locked: money values flagged `private` are masked. */
  privacyLocked: boolean;
  /** Today's local day (defaults to now in Mexico City); dates of this year omit it. */
  today?: DayKey;
}

type LooseTranslate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** The translator over keys only known at runtime (labels the API sends). */
export function dynamicT(localizer: Localizer): {
  t: LooseTranslate;
  has: (key: string) => boolean;
} {
  const t = localizer.t as unknown as LooseTranslate & {
    has?: (key: string) => boolean;
  };
  return {
    t: (key, values) => t(key, values),
    has: (key) => (typeof t.has === 'function' ? t.has(key) : true),
  };
}

/** A label's text: a message key (with its values) or a name from the user's data. */
export function labelText(
  label: AdvisorLabel | null | undefined,
  localizer: Localizer,
): string {
  if (!label) return '';
  if ('text' in label) return typeof label.text === 'string' ? label.text : '';
  if (typeof label.key !== 'string') return '';
  const { t, has } = dynamicT(localizer);
  // A key this build doesn't know yet (an older app, a newer API): nothing
  // rather than the raw key.
  if (!has(label.key)) return '';
  try {
    return t(label.key, label.values);
  } catch {
    return '';
  }
}

/** "1,234" / "2.5": grouped, at most `decimals` decimals, no trailing zeros. */
export function formatNumber(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(Math.abs(value) * factor) / factor;
  const [integer, fraction] = String(rounded).split('.');
  const grouped = (integer ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = value < 0 && rounded !== 0 ? '-' : '';
  return `${sign}${grouped}${fraction ? `.${fraction}` : ''}`;
}

/** Whether a money value must be hidden in this context. */
export function isMasked(
  value: AdvisorValue,
  ctx: Pick<AdvisorFormatContext, 'hideAmounts' | 'privacyLocked'>,
): boolean {
  if (value.kind !== 'money') return false;
  return ctx.hideAmounts || (ctx.privacyLocked && value.private === true);
}

/** `YYYY-MM-DD` → "14 de octubre" (year when not this year); `YYYY-MM` → "Octubre 2026". */
export function formatAdvisorDate(
  value: string,
  ctx: AdvisorFormatContext,
  { short = false }: { short?: boolean } = {},
): string {
  const { locale } = ctx.localizer;
  if (isDayKey(value)) {
    if (short) return shortDate(value, locale);
    return longDate(value, ctx.today ?? todayKey(), locale);
  }
  const month = /^(\d{4})-(\d{2})$/.exec(value);
  if (month) {
    const ref = { year: Number(month[1]), month: Number(month[2]) };
    if (ref.month >= 1 && ref.month <= 12) {
      return short
        ? `${shortMonthLabel(ref, locale)} ${String(ref.year).slice(2)}`
        : monthLabel(ref, locale);
    }
  }
  return value;
}

/** `YYYY-MM-DD` with its year always: "14 de octubre de 2026". */
export function formatAdvisorFullDate(
  value: string,
  ctx: AdvisorFormatContext,
): string {
  return isDayKey(value)
    ? fullDate(value, ctx.localizer.locale)
    : formatAdvisorDate(value, ctx);
}

export interface FormatValueOptions {
  /** Money and numbers: "+"/"-" always (for changes). */
  sign?: MoneyOptions['sign'];
  /** Money in whole units ("$1,235"). */
  wholeUnits?: boolean;
  /** Dates: "14 oct" / "Oct 26". */
  shortDate?: boolean;
}

/** A raw value as text in the user's language, masked when it must be hidden. */
export function formatValue(
  value: AdvisorValue | null | undefined,
  ctx: AdvisorFormatContext,
  options: FormatValueOptions = {},
): string {
  if (!value) return '—';
  const { localizer } = ctx;
  switch (value.kind) {
    case 'money': {
      if (isMasked(value, ctx)) return MASKED_AMOUNT;
      if (!Number.isFinite(value.amount)) return '—';
      return formatMoney(value.amount, value.currency, localizer.locale, {
        sign: options.sign,
        wholeUnits: options.wholeUnits,
      });
    }
    case 'percent': {
      if (!Number.isFinite(value.value)) return '—';
      const text = formatNumber(value.value, 1);
      return `${options.sign === 'always' && value.value > 0 ? '+' : ''}${text}%`;
    }
    case 'number': {
      if (!Number.isFinite(value.value)) return '—';
      const decimals = value.unit === 'mxnPerUsd' ? 4 : 1;
      const text = `${options.sign === 'always' && value.value > 0 ? '+' : ''}${formatNumber(value.value, decimals)}`;
      if (!value.unit || value.unit === 'count') return text;
      const { t } = dynamicT(localizer);
      // Plural by the whole number; the figure itself goes preformatted so
      // decimals read the same in every runtime.
      return t(`advisor.units.${value.unit}`, {
        value: text,
        count: Math.abs(value.value) === 1 ? 1 : 0,
      });
    }
    case 'date':
      return typeof value.value === 'string'
        ? formatAdvisorDate(value.value, ctx, { short: options.shortDate })
        : '—';
    case 'text':
      return labelText(value.label, localizer) || '—';
    default:
      return '—';
  }
}

/** The numeric part of a value (for charts and comparisons), or null. */
export function numericOf(
  value: AdvisorValue | null | undefined,
): number | null {
  if (!value) return null;
  if (value.kind === 'money') return value.amount;
  if (value.kind === 'percent' || value.kind === 'number') return value.value;
  return null;
}
