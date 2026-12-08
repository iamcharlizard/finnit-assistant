import { maskLabelsDeep } from '../finance/mask-deep';
import { nameSubjectOf, type NameSubject } from '../categorize/rename';
import type { Localizer } from '../i18n/translator';
import { accountLabel } from '../finance/accounts';
import { categoryLabel } from '../finance/categories';
import {
  dayKeyOf,
  longDate,
  shortDate,
  timeOf,
  type DayKey,
} from '../finance/dates';
import { formatMoney } from '../finance/money';
import { direction, transactionTitle } from '../finance/transactions';
import { canCancelMovement } from '../finance/transactions';
import { directionChangeOf, type DirectionChange } from './direction';
export { canCancelMovement };
import {
  canConvertToTransfer,
  canRecordCardPayment,
  type ConvertSource,
} from '../transfers/convert';
import { debtHref } from '../debts/view';
import { lenderItemConcept } from '../debts/lender-payment';
import type {
  ApiAttachment,
  ApiTransactionLoanPayment,
  TransactionDetail,
} from './types';

/** Where a movement came from, as the detail names it. */
export type SourceKind = 'manual' | 'bank' | 'statement' | 'receipt' | 'sms';

export function sourceKind(source: string): SourceKind {
  switch (source) {
    case 'imported':
      return 'bank';
    case 'statement':
      return 'statement';
    case 'ocr':
      return 'receipt';
    case 'sms':
      return 'sms';
    default:
      return 'manual';
  }
}

/**
 * What the edit form may change. The API only edits movements created by
 * hand; bank or statement ones keep the bank's data and only take a
 * category. A transfer keeps its amount and date (both sides must agree)
 * and adjustments their amount (the API can't tell their direction).
 * Notes, the name and privacy are the user's on every movement.
 */
export interface EditRules {
  /**
   * The account can change (a manual expense or income, not a transfer's
   * side; the API also refuses a card purchase in installments or a loan's
   * money and says why).
   */
  account: boolean;
  amount: boolean;
  date: boolean;
  merchant: boolean;
  description: boolean;
  category: boolean;
  notes: boolean;
}

export function editRules(
  tx: Pick<TransactionDetail, 'source' | 'type'> &
    Partial<Pick<TransactionDetail, 'transferCounterpart' | 'transferId'>>,
): EditRules {
  const categorizable = tx.type === 'income' || tx.type === 'expense';
  if (tx.source !== 'manual') {
    return {
      account: false,
      amount: false,
      date: false,
      merchant: false,
      description: false,
      category: categorizable,
      notes: true,
    };
  }
  return {
    account: categorizable && !tx.transferCounterpart && !tx.transferId,
    amount: categorizable,
    date: tx.type !== 'transfer',
    merchant: true,
    description: true,
    category: categorizable,
    notes: true,
  };
}

/** Why the movement can't be deleted here, or null when it can. */
export type DeleteBlock = 'adjustment' | null;

export function deleteBlock(tx: Pick<TransactionDetail, 'type'>): DeleteBlock {
  // The balance is fixed again instead (older ones have no direction).
  if (tx.type === 'adjustment') return 'adjustment';
  return null;
}

/**
 * What else happens when the movement is deleted, for the confirmation: a
 * bank one isn't imported again; a transfer goes whole (the other side is
 * deleted, or stays as an expense/income when it came from the bank); a
 * loan payment stays without a movement.
 */
export function deleteNotes(
  tx: Pick<TransactionDetail, 'source' | 'transferCounterpart' | 'loanPayment'>,
  t: Localizer['t'],
): string[] {
  const notes: string[] = [];
  const counterpart = tx.transferCounterpart;
  if (counterpart) {
    notes.push(
      t(
        counterpart.keptOnDelete
          ? 'transaction.deleteNotes.transferKeeps'
          : 'transaction.deleteNotes.transferBoth',
        { account: counterpart.accountName },
      ),
    );
  }
  if (tx.source !== 'manual') notes.push(t('transaction.deleteNotes.bank'));
  if (tx.loanPayment) {
    notes.push(
      t('transaction.deleteNotes.loanPayment', {
        name: tx.loanPayment.debtName,
      }),
    );
  }
  return notes;
}

export interface AttachmentView {
  id: string;
  name: string;
  /** "PDF · 1.2 MB" */
  meta: string;
  /** Download through this site's file proxy; null for legacy links. */
  href: string | null;
}

export function attachmentDownloadHref(id: string): string {
  return `/api/files/attachments/${encodeURIComponent(id)}/file`;
}

/** "1.2 MB", "820 KB", "12 B" (same text on server and browser). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

function fileKind(fileType: string): string {
  if (fileType === 'application/pdf') return 'PDF';
  const image = /^image\/(.+)$/.exec(fileType);
  if (image) return image[1]!.toUpperCase().replace('JPEG', 'JPG');
  return fileType;
}

export function toAttachmentView(
  attachment: ApiAttachment,
  fallbackName: string,
): AttachmentView {
  return {
    id: attachment.id,
    name: attachment.fileName?.trim() || fallbackName,
    meta: [
      fileKind(attachment.fileType),
      attachment.fileSize ? formatFileSize(attachment.fileSize) : null,
    ]
      .filter(Boolean)
      .join(' · '),
    href: attachment.downloadPath
      ? attachmentDownloadHref(attachment.id)
      : null,
  };
}

export interface TransactionDetailView {
  id: string;
  title: string;
  isPrivate: boolean;
  hasOwnAlias: boolean;
  /** The original text ("Ver original"); null when there's none to reveal. */
  original: string | null;
  /** The bank text is behind the privacy PIN ("Ver original" asks for it). */
  originalLocked: boolean;
  /** What the editor's name section starts from. */
  name: NameSubject;
  /** Signed like the lists: "-$80.00", "+$1,200.00". */
  amount: string;
  variant: 'income' | 'expense' | 'neutral';
  typeLabel: string;
  day: DayKey;
  /** "14 de octubre de 2026 · 14:32" */
  dateLabel: string;
  accountLabel: string;
  categoryLabel: string | null;
  sourceKind: SourceKind;
  pending: boolean;
  /** "En proceso": counted, the bank hasn't applied it yet. */
  inProcess: boolean;
  /** "Cancelado": the bank cancelled it; it counts nowhere. */
  cancelled: boolean;
  /**
   * "Marcar como cancelado": an expense or income on a credit card that is
   * not cancelled yet, nor part of a transfer or a loan.
   */
  canCancel: boolean;
  /**
   * "Es un ingreso" / "Es un gasto": a plain expense or income, not a
   * transfer side, a loan's movement or a scheduled payment it paid.
   */
  turn: DirectionChange | null;
  /** The user's notes ("" when none; hidden with the bank text when private). */
  notes: string;
  /** The other side of a transfer (opens its detail). */
  counterpart: {
    transactionId: string;
    label: string;
    transferId: string;
    /** Made from an expense/income: "Deshacer transferencia". */
    converted: boolean;
    /** Where the money went: "Nu → Mi Cuenta" (origin → destination). */
    route: string;
    /** The account the money left and the one it entered. */
    from: string;
    to: string;
    /** Which of them this movement is. */
    side: 'out' | 'in';
  } | null;
  /** An expense/income that can become a transfer; null otherwise. */
  convertSource: ConvertSource | null;
  /**
   * "Registrar como pago a tarjeta de crédito": an expense when the user has
   * a credit card, or an income on a card.
   */
  canRecordCardPayment: boolean;
  /** The recurring payment it paid, linked (its scheduled payment to unlink). */
  recurring: { href: string; label: string; occurrenceId: string } | null;
  /**
   * The loan payment it is: the loan's page, and the scheduled payment to
   * unlink (null when the loan has no schedule: nothing to unlink).
   */
  loan: {
    href: string;
    label: string;
    occurrenceId: string | null;
  } | null;
  /**
   * "Desligar del préstamo": each loan it pays on a scheduled payment, one
   * per loan (a movement may pay several); empty when none can be unlinked
   * (a personal loan's installments are reopened from the loan's page).
   */
  loanUnlinks: ReadonlyArray<{
    occurrenceId: string;
    debtId: string;
    name: string;
  }>;
  /**
   * The whole purchase of a purchase in installments on its card (its page):
   * "Desligar de la compra a meses" takes it off.
   */
  installmentsPurchase: { debtId: string; name: string; href: string } | null;
  /**
   * Every loan it pays ("Pago a Oscar"): each loan with what it put on each
   * installment ("Lavadora 02/06 · $458.33"); null when it pays none.
   */
  loanPayments: TransactionLoanPaymentsView | null;
  /** An expense that pays nothing yet: it can be linked to a loan payment. */
  canLinkLoan: boolean;
  /** The same: it can be linked to a recurring payment (subscription…). */
  canLinkRecurring: boolean;
  /**
   * An expense on a credit card: it can be (or is) the whole purchase or an
   * installment of a purchase in installments.
   */
  canLinkCardInstallment: boolean;
  /**
   * Paso a meses: the bank's credit that returned a purchase when it moved
   * to installments, linked to that purchase in installments (its page). It
   * never counts as a card payment.
   */
  installmentsReversal: { debtId: string; label: string; href: string } | null;
  /**
   * A purchase that moved to installments (its reversal is linked): its
   * installments count in the totals, not it.
   */
  movedToInstallments: { debtId: string; label: string; href: string } | null;
  /**
   * "Es el paso a meses de…": a credit on a credit card (money back) that
   * is not pending, cancelled, the bank difference, a transfer's side, a
   * loan's or a scheduled payment's movement, nor linked already.
   */
  canLinkInstallmentsReversal: boolean;
  attachments: AttachmentView[];
  rules: EditRules;
  deleteBlock: DeleteBlock;
  /**
   * "Diferencia con el banco": what its account's movements miss against the
   * bank's balance; "Recalcular con el saldo del banco" compares them now.
   */
  bankDifference: { accountId: string } | null;
  /** What else deleting does (shown in the confirmation). */
  deleteNotes: string[];
  /** It may be a copy of another movement: "Marcar como duplicado". */
  mergeable: boolean;
}

export function toTransactionDetailView(
  tx: TransactionDetail,
  today: DayKey,
  { locale, t }: Localizer,
  /** The user's open credit cards ("Registrar como pago a tarjeta"). */
  creditCardIds: ReadonlyArray<string> = [],
): TransactionDetailView {
  const dir = direction(tx);
  const day = dayKeyOf(tx.txnDate);
  // Far-away "today" so the year always shows.
  const date = longDate(day, `${Number(day.slice(0, 4)) + 1}-01-01`, locale);
  const time = timeOf(tx.txnDate);
  const original = tx.originalDescription?.trim() || null;
  const title = transactionTitle(tx, t);
  const counterpart = tx.transferCounterpart;
  const recurring = tx.recurringPayment;
  const recurringDay = recurring ? dayKeyOf(recurring.dueDate) : null;
  const loan = tx.loanPayment ?? null;
  const loanDay = loan?.dueDate ? dayKeyOf(loan.dueDate) : null;
  // Paso a meses: the credit linked as a purchase's reversal is neither a
  // transfer nor a card payment (unlink it first).
  const reversalOf = tx.installmentsReversalOf ?? null;
  // The detail always loads `bankDifference`, so a bank adjustment counts.
  const convertible =
    !reversalOf &&
    canConvertToTransfer({
      ...tx,
      bankDifference: Boolean(tx.bankDifference),
    });
  const movedTo = tx.movedToInstallmentsOf ?? null;
  const purchaseOf = tx.installmentsPurchaseOf ?? movedTo;
  const loanPaymentsList =
    tx.loanPayments ?? (loan ? [legacyLoanPayment(loan)] : []);
  // Paying something already: the "Ligar…" actions give way to "Desligar…".
  const linked = Boolean(
    recurring ||
    loan ||
    loanPaymentsList.length > 0 ||
    purchaseOf ||
    tx.paymentLink,
  );
  const canLink = tx.type === 'expense' && !tx.isPending && !linked;

  return {
    id: tx.id,
    title,
    isPrivate: tx.isPrivate,
    hasOwnAlias: Boolean(tx.hasOwnAlias),
    // A transfer's text is the API's own ("Transfer to …"), not the bank's.
    original:
      original && original !== title && (tx.isPrivate || tx.type !== 'transfer')
        ? original
        : null,
    originalLocked: Boolean(tx.originalLocked),
    name: nameSubjectOf(tx),
    amount: formatMoney(
      dir === 'out' ? -Math.abs(tx.amount) : Math.abs(tx.amount),
      tx.currency,
      locale,
      {
        sign: dir === 'unknown' ? 'never' : 'always',
      },
    ),
    variant: dir === 'in' ? 'income' : dir === 'out' ? 'expense' : 'neutral',
    typeLabel: t(`transaction.types.${tx.type}`),
    day,
    dateLabel: time ? `${date} · ${time}` : date,
    accountLabel: tx.account ? accountLabel(tx.account) : '—',
    categoryLabel:
      tx.type === 'income' || tx.type === 'expense'
        ? categoryLabel(tx.category?.name, t)
        : null,
    sourceKind: sourceKind(tx.source),
    pending: tx.isPending,
    inProcess: Boolean(tx.inProcess) && !tx.cancelledAt,
    cancelled: Boolean(tx.cancelledAt),
    canCancel: canCancelMovement(tx) && !counterpart && !tx.loanPayment,
    turn:
      counterpart || loan || recurring || reversalOf
        ? null
        : directionChangeOf(tx, nameSubjectOf(tx)),
    notes: tx.notes?.trim() ?? '',
    counterpart: counterpart
      ? {
          transferId: counterpart.transferId,
          converted: Boolean(counterpart.converted),
          transactionId: counterpart.transactionId,
          label: t(
            counterpart.direction === 'out'
              ? 'transaction.counterpartTo'
              : 'transaction.counterpartFrom',
            { account: counterpart.accountName },
          ),
          ...transferEnds(
            counterpart.direction === 'out' ? 'out' : 'in',
            tx.account ? accountLabel(tx.account) : '—',
            counterpart.accountName,
          ),
        }
      : null,
    // A loan's scheduled payment is shown as the loan payment instead.
    recurring:
      recurring && recurringDay && !loan
        ? {
            href: `/payments?date=${recurringDay}`,
            occurrenceId: recurring.occurrenceId,
            label: t('transaction.recurringPaid', {
              name: recurring.name,
              date: longDate(recurringDay, today, locale),
            }),
          }
        : null,
    loan: loan
      ? {
          href: debtHref({ id: loan.debtId, kind: 'loan' }),
          label: loanDay
            ? t('transaction.loanPaid', {
                name: loan.debtName,
                date: longDate(loanDay, today, locale),
              })
            : t('transaction.loanPaidUnscheduled', { name: loan.debtName }),
          occurrenceId: loan.occurrenceId,
        }
      : null,
    loanPayments: transactionLoanPaymentsView(loanPaymentsList, tx.currency, {
      locale,
      t,
    }),
    loanUnlinks: loanPaymentsList.flatMap((payment) =>
      payment.occurrenceId
        ? [
            {
              occurrenceId: payment.occurrenceId,
              debtId: payment.debtId,
              name: payment.debtName,
            },
          ]
        : [],
    ),
    installmentsPurchase: purchaseOf
      ? {
          debtId: purchaseOf.debtId,
          href: debtHref({ id: purchaseOf.debtId, kind: 'loan' }),
          name: purchaseOf.debtName ?? '',
        }
      : null,
    canLinkLoan: canLink,
    canLinkRecurring: canLink,
    canLinkCardInstallment: canLink && tx.account?.type === 'credit',
    installmentsReversal: reversalOf
      ? {
          debtId: reversalOf.debtId,
          href: debtHref({ id: reversalOf.debtId, kind: 'loan' }),
          label: t('transaction.installmentsReversal.linked', {
            name: reversalOf.debtName ?? '',
          }),
        }
      : null,
    movedToInstallments: movedTo
      ? {
          debtId: movedTo.debtId,
          href: debtHref({ id: movedTo.debtId, kind: 'loan' }),
          label: t('transaction.installmentsReversal.movedPurchase', {
            name: movedTo.debtName ?? '',
          }),
        }
      : null,
    canLinkInstallmentsReversal:
      !reversalOf &&
      tx.account?.type === 'credit' &&
      dir === 'in' &&
      !tx.isPending &&
      !tx.cancelledAt &&
      !tx.bankDifference &&
      !counterpart &&
      !tx.transferId &&
      !loan &&
      (tx.loanPayments?.length ?? 0) === 0 &&
      !recurring,
    attachments: (tx.attachments ?? []).map((a) =>
      toAttachmentView(a, t('transaction.attachments.unnamed')),
    ),
    convertSource:
      convertible && !counterpart && !tx.cancelledAt
        ? {
            id: tx.id,
            type: tx.type,
            balanceEffect: tx.balanceEffect ?? null,
            accountId: tx.accountId,
            currency: tx.currency,
            amount: Math.abs(tx.amount),
            txnDate: tx.txnDate,
          }
        : null,
    canRecordCardPayment:
      convertible &&
      !counterpart &&
      canRecordCardPayment(tx, tx.account?.type, creditCardIds),
    rules: editRules(tx),
    deleteBlock: deleteBlock(tx),
    bankDifference: tx.bankDifference ? { accountId: tx.accountId } : null,
    deleteNotes: deleteNotes(tx, t),
    mergeable: tx.type !== 'adjustment' && !reversalOf,
  };
}

/** A transfer's two accounts, from this side's point of view. */
function transferEnds(side: 'out' | 'in', own: string, other: string) {
  const from = side === 'out' ? own : other;
  const to = side === 'out' ? other : own;
  return { from, to, side, route: `${from} → ${to}` };
}

// ── The loans a movement pays ───────────────────────────────────────────

export interface TransactionLoanPaymentRowView {
  /** The installment or scheduled payment (or the loan, for a payment on its balance). */
  id: string;
  /** "Lavadora 02/06", the loan's name, or "Abono al saldo". */
  concept: string;
  /** "15 dic", "Sin fecha límite", or null (a payment on the balance). */
  dateLabel: string | null;
  amountLabel: string;
  /** "Lavadora 02/06 · $458.33". */
  label: string;
  /** The loan's page. */
  href: string;
}

export interface TransactionLoanPaymentView {
  debtId: string;
  name: string;
  /** The loan's page (/planning/debts/<id>). */
  href: string;
  /** What this movement paid on the loan, "$1,000.00". */
  amountLabel: string | null;
  rows: TransactionLoanPaymentRowView[];
}

export interface TransactionLoanPaymentsView {
  /** "Pago a Oscar" (the lender; the loan's name when it has none). */
  title: string;
  loans: TransactionLoanPaymentView[];
  /** Every loan's rows in one list (loan order, each loan's by date). */
  rows: TransactionLoanPaymentRowView[];
}

function legacyLoanPayment(
  loan: NonNullable<TransactionDetail['loanPayment']>,
): ApiTransactionLoanPayment {
  return {
    ...loan,
    lenderName: null,
    amount: null,
    items: null,
  };
}

/** "Pago a Oscar" and its rows; null when the movement pays no loan. */
export function transactionLoanPaymentsView(
  payments: ReadonlyArray<ApiTransactionLoanPayment>,
  currency: string,
  { locale, t }: Localizer,
): TransactionLoanPaymentsView | null {
  if (payments.length === 0) return null;
  const money = (n: number) => formatMoney(n, currency, locale);
  const loans = payments.map((payment): TransactionLoanPaymentView => {
    const href = debtHref({ id: payment.debtId, kind: 'loan' });
    const items = payment.items ?? [];
    const rows: TransactionLoanPaymentRowView[] = items.map((item) => {
      const concept = lenderItemConcept(item, payment.debtName);
      const amountLabel = money(item.amount);
      const day = item.dueDate ? dayKeyOf(item.dueDate) : null;
      return {
        id: item.id,
        concept,
        dateLabel: day
          ? shortDate(day, locale)
          : item.kind === 'installment'
            ? t('debts.lenderPayment.noDeadline')
            : null,
        amountLabel,
        label: t('transaction.loanPayments.row', {
          concept,
          amount: amountLabel,
        }),
        href,
      };
    });
    if (rows.length === 0 && payment.amount !== null && payment.amount > 0) {
      const concept = t('transaction.loanPayments.balanceOnly');
      const amountLabel = money(payment.amount);
      rows.push({
        id: payment.debtId,
        concept,
        dateLabel: null,
        amountLabel,
        label: t('transaction.loanPayments.row', {
          concept,
          amount: amountLabel,
        }),
        href,
      });
    }
    return {
      debtId: payment.debtId,
      name: payment.debtName,
      href,
      amountLabel: payment.amount !== null ? money(payment.amount) : null,
      rows,
    };
  });
  const first = payments[0]!;
  return {
    title: t('transaction.loanPayments.title', {
      name: first.lenderName ?? first.debtName,
    }),
    loans,
    rows: loans.flatMap((loan) => loan.rows),
  };
}

/**
 * "Ocultar montos": a movement's detail with its displayed amounts masked
 * (summary, loan payments, notes quoting an amount). The edit form is
 * built apart and keeps the real values.
 */
export function maskTransactionDetailView(
  view: TransactionDetailView,
): TransactionDetailView {
  return maskLabelsDeep(view);
}
