import type { ReceiptStatus } from '../receipts/graphql';

export type ScreenshotLineStatus =
  | 'pending'
  | 'matched'
  | 'created'
  | 'ignored';
export type ScreenshotReviewField = 'date' | 'merchant' | 'amount';

/** The scheduled payment (a recurring expense's or a loan's) a line pays. */
export interface ScreenshotLinePayment {
  occurrenceId: string;
  expenseId: string;
  /** Set for a loan's payment. */
  debtId: string | null;
  name: string;
  /** ISO date-only. */
  dueDate: string;
  amount: number;
  currency: string;
  /** Proposed by the app ("Parece el pago de…"), not picked by the user. */
  suggested: boolean;
}

/** Why saving couldn't link a line's movement to its payment (the movement was saved). */
export type ScreenshotPayFailure = 'needsReceiver' | 'failed';

export interface ScreenshotLine {
  id: string;
  /** ISO date-only. */
  date: string;
  merchant: string | null;
  /** 0 when it couldn't be read. */
  amount: number;
  direction: 'in' | 'out';
  inProcess: boolean;
  review: ScreenshotReviewField[];
  /** pending: will be saved; matched: already registered; ignored: left out. */
  status: ScreenshotLineStatus;
  categoryId: string | null;
  matchedTransaction: {
    id: string;
    date: string;
    amount: number;
    name: string | null;
  } | null;
  /** The movement's notes. */
  notes: string | null;
  /** The payment it pays: saving marks it paid with the movement. */
  pays: ScreenshotLinePayment | null;
  /** After saving: the payment couldn't be linked. */
  payFailed: ScreenshotPayFailure | null;
}

export interface ScreenshotImport {
  id: string;
  status: ReceiptStatus;
  accountHint: string | null;
  last4: string | null;
  account: { id: string; name: string; currency: string } | null;
  lines: ScreenshotLine[];
  movementsRead: number;
  errorMessage: string | null;
}

const FIELDS =
  'id status accountHint last4 movementsRead errorMessage account { id name currency } lines { id date merchant amount direction inProcess review status categoryId matchedTransaction { id date amount name } notes pays { occurrenceId expenseId debtId name dueDate amount currency suggested } payFailed }';

/** Only its state, while the server reads it. */
export const SCREENSHOT_STATUS_QUERY = `query ScreenshotStatus($id: ID!) { screenshotImport(id: $id) { id status } }`;
export const SCREENSHOT_IMPORT_QUERY = `query ScreenshotImport($id: ID!) { screenshotImport(id: $id) { ${FIELDS} } }`;
export const SET_SCREENSHOT_ACCOUNT_MUTATION = `mutation SetScreenshotAccount($id: ID!, $accountId: String!) { setScreenshotAccount(id: $id, accountId: $accountId) { ${FIELDS} } }`;
export const UPDATE_SCREENSHOT_LINE_MUTATION = `mutation UpdateScreenshotLine($lineId: ID!, $input: UpdateScreenshotLineInput!) { updateScreenshotLine(lineId: $lineId, input: $input) { ${FIELDS} } }`;
export const CONFIRM_SCREENSHOT_MUTATION = `mutation ConfirmScreenshot($id: ID!) { confirmScreenshotImport(id: $id) { ${FIELDS} } }`;
export const DISCARD_SCREENSHOT_MUTATION = `mutation DiscardScreenshot($id: ID!) { discardScreenshotImport(id: $id) }`;

/** What the review can change in a line (UpdateScreenshotLineInput). */
export interface ScreenshotLineChange {
  date?: string;
  merchant?: string;
  amount?: number;
  direction?: 'in' | 'out';
  inProcess?: boolean;
  categoryId?: string | null;
  /** "" or null clears them. */
  notes?: string | null;
  /** An occurrence id; null: none (also undoes a proposal). */
  pays?: string | null;
  include?: boolean;
}
