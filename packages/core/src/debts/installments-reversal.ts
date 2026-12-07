/**
 * Paso a meses: when a purchase on a credit card moves to installments the
 * bank returns the whole purchase as a credit and bills it month by month.
 * Linking that credit to the purchase in installments
 * (Debt.reversalTransactionId) keeps it from counting as a card payment;
 * the purchase then leaves the totals and its installments count. Shared by
 * the web and the mobile app (the movement's detail).
 */
import type { GqlRunner } from '../graphql/request';
import { dayKeyOf, shortDate } from '../finance/dates';
import { formatMoney } from '../finance/money';
import type { Localizer } from '../i18n/translator';
import type { CardInstallmentPrefill } from './card-installments';

export interface ApiInstallmentsPlanRef {
  debtId: string;
  debtName: string;
}

/** A purchase the credit can be the reversal of. */
export interface ApiInstallmentsReversalCandidate {
  /** `plan:<debtId>` or `purchase:<transactionId>`. */
  key: string;
  /** Null: an expense with no purchase in installments yet. */
  debtId: string | null;
  debtName: string | null;
  purchaseTransactionId: string | null;
  purchaseName: string | null;
  purchaseDate: string;
  /** The whole purchase. */
  amount: number;
  installmentsTotal: number | null;
  /** Same amount, on the purchase day or up to 10 days after it. */
  fits: boolean;
}

export interface ApiInstallmentsReversalOptions {
  accountId: string;
  /** The credit's amount. */
  amount: number;
  linked: ApiInstallmentsPlanRef | null;
  suggestedKey: string | null;
  candidates: ApiInstallmentsReversalCandidate[];
}

export const INSTALLMENTS_REVERSAL_OPTIONS_QUERY = `query InstallmentsReversalOptions($transactionId: ID!) {
  installmentsReversalOptions(transactionId: $transactionId) {
    accountId amount suggestedKey
    linked { debtId debtName }
    candidates { key debtId debtName purchaseTransactionId purchaseName purchaseDate amount installmentsTotal fits }
  }
}`;

export const LINK_INSTALLMENTS_REVERSAL_MUTATION = `mutation LinkInstallmentsReversal($debtId: ID!, $transactionId: ID!, $purchaseTransactionId: ID) { linkInstallmentsReversal(debtId: $debtId, transactionId: $transactionId, purchaseTransactionId: $purchaseTransactionId) { id name } }`;

export const UNLINK_INSTALLMENTS_REVERSAL_MUTATION = `mutation UnlinkInstallmentsReversal($debtId: ID!) { unlinkInstallmentsReversal(debtId: $debtId) { id name } }`;

export async function loadInstallmentsReversalOptions(
  transactionId: string,
  run: GqlRunner,
): Promise<ApiInstallmentsReversalOptions> {
  const data = await run<{
    installmentsReversalOptions: ApiInstallmentsReversalOptions;
  }>(INSTALLMENTS_REVERSAL_OPTIONS_QUERY, { transactionId });
  return data.installmentsReversalOptions;
}

/**
 * Links the credit `transactionId` as the reversal of the plan `debtId`
 * (and `purchaseTransactionId` as its purchase when the plan has none).
 * Returns the plan's name ("Ligado a {name}").
 */
export async function linkInstallmentsReversal(
  transactionId: string,
  debtId: string,
  purchaseTransactionId: string | null,
  run: GqlRunner,
): Promise<{ id: string; name: string }> {
  const data = await run<{
    linkInstallmentsReversal: { id: string; name: string };
  }>(LINK_INSTALLMENTS_REVERSAL_MUTATION, {
    debtId,
    transactionId,
    purchaseTransactionId,
  });
  return data.linkInstallmentsReversal;
}

/** The credit counts as a payment to the card again. */
export async function unlinkInstallmentsReversal(
  debtId: string,
  run: GqlRunner,
): Promise<{ id: string; name: string }> {
  const data = await run<{
    unlinkInstallmentsReversal: { id: string; name: string };
  }>(UNLINK_INSTALLMENTS_REVERSAL_MUTATION, { debtId });
  return data.unlinkInstallmentsReversal;
}

export interface InstallmentsReversalRow {
  key: string;
  /** The plan's name, else the expense's. */
  title: string;
  /** "Compra a meses de $5,098.00 del 3 nov" / "Gasto de … · sin compra a meses". */
  meta: string;
  /** "Se creará su compra a meses…" for an expense without a plan. */
  hint: string | null;
  proposed: boolean;
  fits: boolean;
  /** `link`: a plan (linkInstallmentsReversal); `create`: a new plan first. */
  action: 'link' | 'create';
  candidate: ApiInstallmentsReversalCandidate;
}

export interface InstallmentsReversalView {
  /** "Es el paso a meses de {name}: …" when linked. */
  linked: string | null;
  linkedDebtId: string | null;
  /** The credit's amount, "$5,098.00". */
  amountLabel: string;
  /** "Buscando compras de $5,098.00…". */
  loading: string;
  /** "No hay compras de $5,098.00 …" (show it when `rows` is empty). */
  empty: string;
  rows: InstallmentsReversalRow[];
  /** The row to start with (the suggested one). */
  initialKey: string | null;
}

export function toInstallmentsReversalView(
  options: ApiInstallmentsReversalOptions,
  currency: string,
  { locale, t }: Localizer,
): InstallmentsReversalView {
  const money = (n: number) => formatMoney(n, currency, locale);
  const date = (iso: string) => shortDate(dayKeyOf(iso), locale);
  const amountLabel = money(options.amount);
  const rows = options.candidates.map((c): InstallmentsReversalRow => {
    const plan = c.debtId !== null;
    const values = { amount: money(c.amount), date: date(c.purchaseDate) };
    return {
      key: c.key,
      title:
        (plan ? c.debtName : c.purchaseName) ||
        c.purchaseName ||
        t('transaction.installmentsReversal.unnamed'),
      meta: plan
        ? t('transaction.installmentsReversal.planMeta', values)
        : t('transaction.installmentsReversal.purchaseMeta', values),
      hint: plan ? null : t('transaction.installmentsReversal.createHint'),
      proposed: options.suggestedKey === c.key,
      fits: c.fits,
      action: plan ? 'link' : 'create',
      candidate: c,
    };
  });
  return {
    linked: options.linked
      ? t('transaction.installmentsReversal.linked', {
          name: options.linked.debtName,
        })
      : null,
    linkedDebtId: options.linked?.debtId ?? null,
    amountLabel,
    loading: t('transaction.installmentsReversal.loading', {
      amount: amountLabel,
    }),
    empty: t('transaction.installmentsReversal.empty', {
      amount: amountLabel,
    }),
    rows,
    initialKey:
      options.suggestedKey &&
      rows.some((row) => row.key === options.suggestedKey)
        ? options.suggestedKey
        : null,
  };
}

/** "El banco devolvió $5,098.00 el 8 nov al pasar una compra a meses…". */
export function installmentsReversalDescription(
  credit: { amount: number; currency: string; txnDate: string },
  { locale, t }: Localizer,
): string {
  return t('transaction.installmentsReversal.description', {
    amount: formatMoney(Math.abs(credit.amount), credit.currency, locale),
    date: shortDate(dayKeyOf(credit.txnDate), locale),
  });
}

/**
 * "Crear compra a meses" from an expense without a plan: the new plan
 * starts from that expense (its purchase) and the credit (its reversal),
 * on the credit's card. Only the months are left to pick.
 */
export function reversalPlanPrefill(
  candidate: ApiInstallmentsReversalCandidate,
  credit: { id: string; accountId: string },
): CardInstallmentPrefill {
  return {
    ...(candidate.purchaseName ? { name: candidate.purchaseName } : {}),
    accountId: credit.accountId,
    principal: candidate.amount.toFixed(2),
    purchaseDate: dayKeyOf(candidate.purchaseDate),
    ...(candidate.purchaseTransactionId
      ? { purchaseTransactionId: candidate.purchaseTransactionId }
      : {}),
    reversalTransactionId: credit.id,
  };
}
