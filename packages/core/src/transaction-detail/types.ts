import {
  TRANSACTION_FIELDS,
  type ApiTransaction,
  type CategorySource,
} from '../finance/types';

/** A file attached to the movement (receipt, invoice…). */
export interface ApiAttachment {
  id: string;
  fileName: string | null;
  fileType: string;
  fileSize: number | null;
  /** Null for legacy external links: those can't be downloaded here. */
  downloadPath: string | null;
  uploadedAt: string;
}

/** A movement as its detail screen reads it (transaction(id)). */
export interface TransactionDetail extends ApiTransaction {
  /** The bank's/user's text; transaction(id) returns it even for private ones (not behind a locked PIN). */
  originalDescription: string | null;
  /** The bank text is behind the privacy PIN (protected automatic name). */
  originalLocked?: boolean;
  /** The user's notes (null for private movements outside the detail). */
  notes: string | null;
  categorySource: CategorySource | null;
  attachments: ApiAttachment[] | null;
  transferCounterpart: {
    transferId: string;
    /** Made from an expense/income: it can be undone. */
    converted: boolean;
    transactionId: string;
    accountId: string;
    accountName: string;
    direction: 'in' | 'out';
    /** Deleting keeps the other side as an expense/income (bank or converted). */
    keptOnDelete?: boolean;
  } | null;
  recurringPayment: {
    occurrenceId: string;
    recurringExpenseId: string;
    name: string;
    dueDate: string;
  } | null;
  /** "Diferencia con el banco" of a bank-linked account (recalculated on each sync). */
  bankDifference?: boolean | null;
  /** The loan payment it is (with its scheduled payment, when there is one). Deprecated: the first of `loanPayments`. */
  loanPayment?: {
    debtId: string;
    debtName: string;
    occurrenceId: string | null;
    dueDate: string | null;
  } | null;
  /** Every loan it pays (one movement may pay several loans of one lender). */
  loanPayments?: ApiTransactionLoanPayment[] | null;
}

/** What a movement's payment put on one installment or scheduled payment. */
export interface ApiTransactionLoanPaymentItem {
  id: string;
  kind: 'installment' | 'occurrence';
  description: string | null;
  /** 0 for scheduled payments. */
  number: number;
  of: number;
  /** Null: without a deadline. */
  dueDate: string | null;
  amount: number;
}

export interface ApiTransactionLoanPayment {
  debtId: string;
  debtName: string;
  lenderName: string | null;
  amount: number | null;
  items: ApiTransactionLoanPaymentItem[] | null;
  occurrenceId: string | null;
  dueDate: string | null;
}

export const TRANSACTION_LOAN_PAYMENTS_FIELDS =
  'loanPayments { debtId debtName lenderName amount occurrenceId dueDate items { id kind description number of dueDate amount } }';

export const TRANSACTION_DETAIL_FIELDS = `${TRANSACTION_FIELDS} originalDescription originalLocked notes categorySource attachments { id fileName fileType fileSize downloadPath uploadedAt } transferCounterpart { transferId converted transactionId accountId accountName direction keptOnDelete } recurringPayment { occurrenceId recurringExpenseId name dueDate } loanPayment { debtId debtName occurrenceId dueDate } ${TRANSACTION_LOAN_PAYMENTS_FIELDS} bankDifference installmentsReversalOf { debtId debtName } movedToInstallmentsOf { debtId debtName } installmentsPurchaseOf { debtId debtName }`;

/** Where the editor's suggested category comes from (never AI). */
export type SimilarCategorySource = 'rule' | 'automatic_name' | 'history';

/** similarCategory(transactionId): the user's own patterns' category. */
export interface SimilarCategory {
  categoryId: string;
  source: SimilarCategorySource;
  /** Similar movements with it (history only). */
  count: number;
}

/** A category for the edit form's picker (key orders the income group). */
export interface DetailCategory {
  id: string;
  name: string;
  parentId: string | null;
  key: string | null;
}

export const TRANSACTION_DETAIL_QUERY = `query TransactionDetail($id: String!) {
  transaction(id: $id) { ${TRANSACTION_DETAIL_FIELDS} }
  categories { id name parentId key kind icon }
  creditCards: accounts(first: 100, type: credit, archived: false) { edges { node { id } } }
  accountChoices: accounts(first: 100, archived: false) { edges { node { id name type currency balanceCurrent archived metadata { nickname bank last4 } } } }
}`;
