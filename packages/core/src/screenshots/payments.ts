/**
 * "Es el pago de…" in a screenshot's review: the scheduled payments (a
 * recurring expense's or a loan's) a line's movement can pay, as the
 * expense form lists them (`@finnit/core/recurring/pay`), and what saving
 * couldn't link. The API proposes one per line and pays them on saving.
 */
import {
  dayKeyOf,
  relativeDayLabel,
  shortDate,
  type DayKey,
} from '../finance/dates';
import { formatMoney } from '../finance/money';
import type { Localizer } from '../i18n/translator';
import { payableVariables, type PayableOption } from '../recurring/pay';
import type {
  ScreenshotImport,
  ScreenshotLine,
  ScreenshotLinePayment,
  ScreenshotPayFailure,
} from './graphql';
import type { LineDraft } from './view';

/** The payments query's range: around today, reaching the screenshot's oldest movement. */
export function screenshotPayableVariables(
  shot: { lines: Pick<ScreenshotLine, 'date'>[] } | null,
  today: DayKey,
) {
  const days = (shot?.lines ?? []).map((line) => dayKeyOf(line.date)).sort();
  return payableVariables(today, days[0]);
}

/** A line's payment as the picker lists it (when the payments query doesn't reach it). */
export function payableOfLinePayment(
  pays: ScreenshotLinePayment,
  today: DayKey,
  { locale, t }: Localizer,
): PayableOption {
  const day = dayKeyOf(pays.dueDate);
  return {
    occurrenceId: pays.occurrenceId,
    debtId: pays.debtId,
    expenseId: pays.expenseId,
    name: pays.name,
    day,
    label: `${pays.name} · ${shortDate(day, locale)}`,
    dateLabel: t('finance.payment.when', {
      relative: relativeDayLabel(day, today, locale),
      date: shortDate(day, locale),
    }),
    amount: pays.amount,
    currency: pays.currency,
    amountLabel: formatMoney(pays.amount, pays.currency, locale),
    accountId: null,
    categoryId: null,
    paidWithoutExpense: false,
    merchantPattern: null,
    isVariableAmount: false,
    originalCurrency: null,
  };
}

/**
 * What a line's "Es el pago de…" offers: the payable payments no other
 * line of the screenshot pays (one payment, one movement), plus the one
 * this line pays now.
 */
export function linePayableOptions(
  shot: Pick<ScreenshotImport, 'lines'>,
  line: ScreenshotLine,
  options: PayableOption[],
  today: DayKey,
  localizer: Localizer,
): PayableOption[] {
  const taken = new Set(
    shot.lines
      .filter((other) => other.id !== line.id && other.status !== 'ignored')
      .flatMap((other) => (other.pays ? [other.pays.occurrenceId] : [])),
  );
  const open = options.filter((o) => !taken.has(o.occurrenceId));
  if (
    line.pays &&
    !open.some((o) => o.occurrenceId === line.pays!.occurrenceId)
  ) {
    return [payableOfLinePayment(line.pays, today, localizer), ...open];
  }
  return open;
}

/** Picking a payment for a line: a category still empty takes the payment's. */
export function withLinePayment(
  draft: LineDraft,
  option: PayableOption | null,
): LineDraft {
  return {
    ...draft,
    pays: option?.occurrenceId ?? null,
    ...(option?.categoryId && !draft.categoryId
      ? { categoryId: option.categoryId }
      : {}),
  };
}

/** A movement saved without its payment, and why. */
export interface UnlinkedPayment {
  /** The movement's name. */
  merchant: string;
  /** The payment's name. */
  payment: string;
  reason: ScreenshotPayFailure;
}

/** After saving: the movements whose payment couldn't be linked (they were saved). */
export function unlinkedPayments(
  shot: Pick<ScreenshotImport, 'lines'>,
): UnlinkedPayment[] {
  return shot.lines.flatMap((line) =>
    line.payFailed
      ? [
          {
            merchant: line.merchant ?? '',
            payment: line.pays?.name ?? '',
            reason: line.payFailed,
          },
        ]
      : [],
  );
}
