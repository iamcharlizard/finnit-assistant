import type { GqlRunner } from '@finnit/core/graphql/request';
import type { DayKey } from '@finnit/core/finance/dates';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { linkErrorKey } from '@finnit/core/transaction-detail/link-errors';
import type { Translate } from '@finnit/core/i18n/translator';
import {
  buildCreateDebtInput,
  buildUpdateDebtInput,
  type DebtForm,
  type PaymentMovement,
} from '@finnit/core/debts/form';
import {
  buildChargeInput,
  type ChargeForm,
} from '@finnit/core/debts/charge-form';
import { buildLoanInput, type LoanForm } from '@finnit/core/debts/loan-form';
import {
  buildCardInstallmentInput,
  type CardInstallmentForm,
  type CardPlanBalance,
} from '@finnit/core/debts/card-installments';
import {
  LOAN_CANDIDATE_FIELDS,
  LOAN_DRAFT_FIELDS,
  PAYOFF_FIELDS,
  type ApiLoanDraft,
  type ApiLoanPaymentCandidate,
  type ApiPayoffProjection,
  type PayoffStrategy,
  type LoanType,
} from '@finnit/core/debts/types';

import {
  LENDER_REOPEN_OPTIONS_QUERY,
  REOPEN_LENDER_PAYMENT_MUTATION,
  type ApiLenderReopenOptions,
  LENDER_PAYMENT_ITEMS_QUERY,
  lenderPaymentErrorKey,
  lenderTargetOf,
  RECORD_LENDER_PAYMENT_MUTATION,
  type ApiLenderPaymentItems,
  type LenderTarget,
} from '@finnit/core/debts/lender-payment';

/** Debt mutations and the payoff plan, run from client components. */

export const SET_CARD_PLAN_BALANCE_MUTATION = `mutation SetCardPlanBalance($debtId: ID!, $mode: CardPlanBalance!) { setCardPlanBalance(debtId: $debtId, mode: $mode) { id cardBalanceFrom } }`;

/**
 * "¿Ya está en el saldo?" for a running purchase in installments on a
 * manual card: 'included' (what's left is in the card's balance) or 'add'
 * (the API adds it). The API answers `cardPlanBalanceNotAllowed` for a
 * purchase with its expense or reversal, or on a card a bank updates.
 */
export async function setCardPlanBalance(
  debtId: string,
  mode: CardPlanBalance,
  run: GqlRunner,
): Promise<{ id: string; cardBalanceFrom: string | null }> {
  const data = await run<{
    setCardPlanBalance: { id: string; cardBalanceFrom: string | null };
  }>(SET_CARD_PLAN_BALANCE_MUTATION, { debtId, mode });
  return data.setCardPlanBalance;
}

/** The API's reason for a `cardBalance` it doesn't take there. */
export const CARD_PLAN_BALANCE_NOT_ALLOWED = 'cardPlanBalanceNotAllowed';

export const CREATE_DEBT_MUTATION = `mutation CreateDebt($input: CreateDebtInput!) { createDebt(input: $input) { id } }`;

export const UPDATE_LOAN_MUTATION = `mutation UpdateLoan($id: ID!, $input: UpdateLoanInput!, $expectedVersion: Int) { updateLoan(id: $id, input: $input, expectedVersion: $expectedVersion) { id } }`;
export const UPDATE_DEBT_MUTATION = `mutation UpdateDebt($id: String!, $input: UpdateDebtInput!, $expectedVersion: Int) { updateDebt(id: $id, input: $input, expectedVersion: $expectedVersion) { id } }`;

export const DELETE_DEBT_MUTATION = `mutation DeleteDebt($id: String!, $expectedVersion: Int) { deleteDebt(id: $id, expectedVersion: $expectedVersion) }`;

export const CREATE_TRANSFER_MUTATION = `mutation CreateTransfer($input: CreateTransferInput!) { createTransfer(input: $input) { id fromTxnId } }`;

export const CREATE_DEBT_PAYMENT_MUTATION = `mutation CreateDebtPayment($input: CreateDebtPaymentInput!) { createDebtPayment(input: $input) { id } }`;

export const RECORD_DEBT_PAYMENT_MUTATION = `mutation RecordDebtPayment($input: RecordDebtPaymentInput!) { recordDebtPayment(input: $input) { id } }`;

export const ACCEPT_SUGGESTION_AS_LOAN_MUTATION = `mutation AcceptSuggestionAsLoan($fingerprint: ID!, $input: AcceptSuggestionAsLoanInput!) { acceptRecurringSuggestionAsLoan(fingerprint: $fingerprint, input: $input) { id name } }`;

export const LOAN_DRAFT_QUERY = `query LoanDraft($fingerprint: ID!) { recurringSuggestionLoanDraft(fingerprint: $fingerprint) { ${LOAN_DRAFT_FIELDS} } }`;

export const ADD_DEBT_CHARGE_MUTATION = `mutation AddDebtCharge($input: AddDebtChargeInput!) { addDebtCharge(input: $input) { id } }`;

export const UPDATE_DEBT_CHARGE_MUTATION = `mutation UpdateDebtCharge($id: ID!, $input: UpdateDebtChargeInput!, $expectedVersion: Int) { updateDebtCharge(id: $id, input: $input, expectedVersion: $expectedVersion) { id } }`;

export const RESCHEDULE_LOAN_PAYMENT_MUTATION = `mutation RescheduleLoanPayment($occurrenceId: ID!, $dueDate: DateTime!) { rescheduleLoanPayment(occurrenceId: $occurrenceId, dueDate: $dueDate) { id } }`;

export const DELETE_DEBT_CHARGE_MUTATION = `mutation DeleteDebtCharge($id: ID!, $expectedVersion: Int) { deleteDebtCharge(id: $id, expectedVersion: $expectedVersion) { id } }`;

export const DELETE_HISTORICAL_PAYMENT_MUTATION = `mutation DeleteHistoricalDebtPayment($id: ID!) { deleteHistoricalDebtPayment(id: $id) }`;

export const LOAN_CANDIDATES_QUERY = `query LoanPaymentCandidates($debtId: ID!) { loanPaymentCandidates(debtId: $debtId) { ${LOAN_CANDIDATE_FIELDS} } }`;

export const CONFIRM_LOAN_PAYMENT_MUTATION = `mutation ConfirmLoanPayment($occurrenceId: ID!, $transactionId: ID!) { confirmLoanPayment(occurrenceId: $occurrenceId, transactionId: $transactionId) { id } }`;

/** Both strategies in one request, with the same debts and extra payment. */
export const PAYOFF_COMPARISON_QUERY = `query PayoffComparison($avalanche: PayoffStrategyInput!, $snowball: PayoffStrategyInput!) {
  avalanche: payoffStrategy(input: $avalanche) { ${PAYOFF_FIELDS} }
  snowball: payoffStrategy(input: $snowball) { ${PAYOFF_FIELDS} }
}`;

export type DebtTarget =
  | { mode: 'create' }
  | { mode: 'edit'; id: string; initial: DebtForm };

/** Saves the dialog. Returns false when an edit changed nothing. */
export async function saveDebt(
  form: DebtForm,
  target: DebtTarget,
  run: GqlRunner,
): Promise<boolean> {
  if (target.mode === 'create') {
    await run(CREATE_DEBT_MUTATION, { input: buildCreateDebtInput(form) });
    return true;
  }
  const input = buildUpdateDebtInput(form, target.initial);
  if (!input) return false;
  await run(UPDATE_DEBT_MUTATION, { id: target.id, input });
  return true;
}

export const UPDATE_CARD_INSTALLMENT_MUTATION = `mutation UpdateCardInstallment($input: UpdateCardInstallmentInput!) { updateCardInstallment(input: $input) { id } }`;

/**
 * Changes one installment of a card purchase: its day (with
 * `shiftFollowing`, the next ones go to that day of the following months)
 * and its amount.
 */
export async function updateCardInstallment(
  input: {
    occurrenceId: string;
    dueDate: DayKey;
    amount: number;
    shiftFollowing: boolean;
  },
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_CARD_INSTALLMENT_MUTATION, { input });
}

export const UPDATE_CHARGE_INSTALLMENT_MUTATION = `mutation UpdateChargeInstallment($input: UpdateChargeInstallmentInput!, $expectedVersion: Int) { updateChargeInstallment(input: $input, expectedVersion: $expectedVersion) { id } }`;

export const SETTLE_CHARGE_INSTALLMENTS_MUTATION = `mutation SettleChargeInstallments($input: SettleChargeInstallmentsInput!, $expectedVersion: Int) { settleChargeInstallments(input: $input, expectedVersion: $expectedVersion) { id } }`;

/**
 * Changes one open installment of a financed purchase: another of the
 * loan's due dates (with `shiftFollowing` the next ones move by as many
 * due dates) and/or another amount.
 */
export async function updateChargeInstallment(
  input: {
    id: string;
    dueDate?: DayKey;
    amount?: number;
    shiftFollowing?: boolean;
  },
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_CHARGE_INSTALLMENT_MUTATION, { input });
}

/** How a purchase's installments go back to adding up to its total. */
export type ChargeSettleMode = 'total' | 'spread';

/**
 * When a purchase's installments don't add up to its total: `total` makes
 * the total their sum, `spread` spreads the difference over the open ones.
 */
export async function settleChargeInstallments(
  chargeId: string,
  mode: ChargeSettleMode,
  run: GqlRunner,
): Promise<void> {
  await run(SETTLE_CHARGE_INSTALLMENTS_MUTATION, { input: { chargeId, mode } });
}

/** A new debt that is not a loan ("Otra deuda"); returns its id. */
export async function createOtherDebt(
  form: DebtForm,
  run: GqlRunner,
): Promise<string> {
  const data = await run<{ createDebt: { id: string } }>(CREATE_DEBT_MUTATION, {
    input: buildCreateDebtInput({ ...form, kind: 'other' }),
  });
  return data.createDebt.id;
}

/** A new card purchase in monthly installments; returns its id. */
export async function saveCardInstallments(
  form: CardInstallmentForm,
  run: GqlRunner,
): Promise<string> {
  const data = await run<{ createDebt: { id: string } }>(CREATE_DEBT_MUTATION, {
    input: buildCardInstallmentInput(form),
  });
  return data.createDebt.id;
}

/** Saves the details tab; the API recomputes the terms if needed. */
export async function updateLoan(
  id: string,
  input: Record<string, unknown>,
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_LOAN_MUTATION, { id, input });
}

export async function deleteDebt(id: string, run: GqlRunner): Promise<void> {
  await run(DELETE_DEBT_MUTATION, { id });
}

/**
 * Saves a new loan, or a recurring suggestion as a loan (its detected
 * charges become paid installments). Returns the loan's id.
 */
export async function saveLoan(
  form: LoanForm,
  fingerprint: string | null,
  run: GqlRunner,
  {
    mergeIntoDebtId,
  }: {
    /** "Agregar ahí": add it to that loan instead of creating one. */
    mergeIntoDebtId?: string;
  } = {},
): Promise<string> {
  const input = {
    ...buildLoanInput(form),
    ...(mergeIntoDebtId && !fingerprint && { mergeIntoDebtId }),
  };
  if (fingerprint) {
    const data = await run<{ acceptRecurringSuggestionAsLoan: { id: string } }>(
      ACCEPT_SUGGESTION_AS_LOAN_MUTATION,
      { fingerprint, input },
    );
    return data.acceptRecurringSuggestionAsLoan.id;
  }
  const data = await run<{ createDebt: { id: string } }>(CREATE_DEBT_MUTATION, {
    input,
  });
  return data.createDebt.id;
}

export const LOAN_MERGE_CANDIDATES_QUERY = `query LoanMergeCandidates($loanType: LoanType!, $lenderName: String, $lenderContactId: ID) { loanMergeCandidates(loanType: $loanType, lenderName: $lenderName, lenderContactId: $lenderContactId) { id name lenderName loanType remainingBalance } }`;

/** A loan a new purchase or amount could join (same lender). */
export interface MergeCandidate {
  id: string;
  name: string;
  lenderName: string | null;
  loanType: LoanType | null;
  remainingBalance: number;
}

/**
 * Purchase financing or personal loans still owed with that institution
 * (accents and case ignored) or contact; [] for other types or no lender.
 */
export async function loadMergeCandidates(
  {
    loanType,
    lenderName,
    lenderContactId,
  }: {
    loanType: LoanType;
    lenderName?: string | null;
    lenderContactId?: string | null;
  },
  run: GqlRunner,
): Promise<MergeCandidate[]> {
  if (loanType !== 'purchase_financing' && loanType !== 'personal') return [];
  const name = lenderName?.trim() || null;
  if (!name && !lenderContactId) return [];
  const data = await run<{ loanMergeCandidates: MergeCandidate[] }>(
    LOAN_MERGE_CANDIDATES_QUERY,
    { loanType, lenderName: name, lenderContactId: lenderContactId || null },
  );
  return data.loanMergeCandidates;
}

/** The loan the AI and the detected charges propose for a suggestion. */
export async function loadLoanDraft(
  fingerprint: string,
  run: GqlRunner,
): Promise<ApiLoanDraft> {
  const data = await run<{ recurringSuggestionLoanDraft: ApiLoanDraft }>(
    LOAN_DRAFT_QUERY,
    { fingerprint },
  );
  return data.recurringSuggestionLoanDraft;
}

export async function addDebtCharge(
  form: ChargeForm,
  debtId: string,
  run: GqlRunner,
): Promise<void> {
  await run(ADD_DEBT_CHARGE_MUTATION, {
    input: buildChargeInput(form, debtId),
  });
}

export async function updateDebtCharge(
  form: ChargeForm,
  id: string,
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_DEBT_CHARGE_MUTATION, { id, input: buildChargeInput(form) });
}

/** Moves an open scheduled payment to another day. */
export async function rescheduleLoanPayment(
  occurrenceId: string,
  dueDate: DayKey,
  run: GqlRunner,
): Promise<void> {
  await run(RESCHEDULE_LOAN_PAYMENT_MUTATION, { occurrenceId, dueDate });
}

export async function deleteDebtCharge(
  id: string,
  run: GqlRunner,
): Promise<void> {
  await run(DELETE_DEBT_CHARGE_MUTATION, { id });
}

export async function deleteHistoricalPayment(
  id: string,
  run: GqlRunner,
): Promise<void> {
  await run(DELETE_HISTORICAL_PAYMENT_MUTATION, { id });
}

export async function loadLoanCandidates(
  debtId: string,
  run: GqlRunner,
): Promise<ApiLoanPaymentCandidate[]> {
  const data = await run<{ loanPaymentCandidates: ApiLoanPaymentCandidate[] }>(
    LOAN_CANDIDATES_QUERY,
    { debtId },
  );
  return data.loanPaymentCandidates;
}

export async function confirmLoanPayment(
  candidate: Pick<ApiLoanPaymentCandidate, 'occurrenceId' | 'transactionId'>,
  run: GqlRunner,
): Promise<void> {
  await run(CONFIRM_LOAN_PAYMENT_MUTATION, {
    occurrenceId: candidate.occurrenceId,
    transactionId: candidate.transactionId,
  });
}

/**
 * The transfer was saved but couldn't be linked to the debt. The API
 * doesn't delete transfers, so it stays and the message says so.
 */
export class PaymentLinkError extends Error {
  constructor(readonly reason: unknown) {
    super((reason as { message?: string } | null)?.message ?? 'Link failed');
    this.name = 'PaymentLinkError';
  }
}

/**
 * Records a payment (see paymentMode).
 * - An expense: one call that saves the movement, the debt payment and the
 *   scheduled payment it pays (the oldest open one unless `occurrenceId`),
 *   all or nothing.
 * - A transfer to the linked card: the transfer first, then the debt payment
 *   that points at it (createDebtPayment needs an existing transaction).
 */
export async function registerDebtPayment(
  debtId: string,
  movement: PaymentMovement,
  run: GqlRunner,
  {
    occurrenceId,
    occurrenceIds,
    surplus,
  }: {
    occurrenceId?: string;
    /**
     * Purchase financing and personal loans: the pending payments it covers
     * (split in date order; [] = a payment to the balance, abono).
     */
    occurrenceIds?: string[];
    surplus?: 'next' | 'balance';
  } = {},
): Promise<void> {
  if (movement.kind === 'expense') {
    const { input } = movement;
    await run(RECORD_DEBT_PAYMENT_MUTATION, {
      input: {
        debtId,
        accountId: input.accountId,
        amount: input.amount,
        date: input.txnDate,
        ...(input.categoryId && { categoryId: input.categoryId }),
        ...(occurrenceIds
          ? { occurrenceIds, surplus: surplus ?? 'balance' }
          : occurrenceId && { occurrenceId }),
      },
    });
    return;
  }

  const data = await run<{ createTransfer: { fromTxnId: string } }>(
    CREATE_TRANSFER_MUTATION,
    { input: movement.input },
  );
  try {
    await run(CREATE_DEBT_PAYMENT_MUTATION, {
      input: {
        debtId,
        transactionId: data.createTransfer.fromTxnId,
        amount: movement.input.amount,
        date: movement.input.txnDate,
      },
    });
  } catch (error) {
    throw new PaymentLinkError(error);
  }
}

export async function loadPayoffComparison(
  debtIds: string[],
  extraPayment: number,
  run: GqlRunner,
): Promise<Record<PayoffStrategy, ApiPayoffProjection[]>> {
  return run<Record<PayoffStrategy, ApiPayoffProjection[]>>(
    PAYOFF_COMPARISON_QUERY,
    {
      avalanche: { debtIds, extraPayment, strategy: 'avalanche' },
      snowball: { debtIds, extraPayment, strategy: 'snowball' },
    },
  );
}

/** API messages are English; show ours in the user's language. */
const MESSAGES: [RegExp, Parameters<Translate>[0]][] = [
  [/cannot delete debt with existing payments/i, 'debts.errors.hasPayments'],
  [/unique constraint/i, 'debts.errors.duplicateName'],
  [/exceeds remaining debt balance/i, 'debts.errors.overpayment'],
  [/insufficient balance/i, 'debts.errors.insufficientBalance'],
  [/currency conversion/i, 'debts.errors.currency'],
  [/linked account not found/i, 'debts.errors.account'],
  [/principal cannot be less/i, 'debts.errors.principalBelowPaid'],
  [/debt not found/i, 'debts.errors.notFound'],
  [/exceed the (new )?amount to repay/i, 'debts.errors.paidTooMuch'],
  [/total to repay cannot be less/i, 'debts.errors.totalBelowPrincipal'],
  [
    /cannot be less than the payments already made/i,
    'debts.errors.installmentsBelowPaid',
  ],
  [
    /first payment date is too late|give the first payment date/i,
    'debts.errors.firstPaymentTooLate',
  ],
  [/recurring suggestion not found/i, 'debts.errors.suggestionGone'],
  [/already linked to a movement/i, 'debts.errors.alreadyLinked'],
  [/only an expense can pay a loan/i, 'debts.errors.notExpense'],
  [/reopen the skipped payment/i, 'debts.errors.skippedPayment'],
  [/has no movement linked/i, 'debts.errors.notLinked'],
  [
    /already pays something else|already marked as paid/i,
    'debts.errors.candidateTaken',
  ],
  [/already exists/i, 'debts.errors.duplicateName'],
  [/deposit account not found|account not found/i, 'debts.errors.account'],
  [/choose the payment frequency/i, 'debts.errors.frequency'],
  [/has a fixed payment/i, 'debts.errors.fixedPayment'],
  [/already a payment on that date/i, 'debts.errors.dateTaken'],
  [/only open payments can be moved/i, 'debts.errors.notOpen'],
  [/first payment cannot be before/i, 'debts.errors.firstPaymentAfterDate'],
  [
    /payments already made cannot exceed the number/i,
    'debts.errors.installmentsPaidCount',
  ],
];

export function debtErrorMessage(error: unknown, t: Translate): string {
  const cause = error instanceof PaymentLinkError ? error.reason : error;
  const linked = linkErrorKey(cause);
  const message = (cause as { message?: string } | null)?.message ?? '';
  const known = MESSAGES.find(([pattern]) => pattern.test(message));
  // The area's own wording first (it may say "gasto"), then the API's reason.
  const text = known
    ? t(known[1])
    : linked
      ? t(linked)
      : (cause as { code?: string } | null)?.code === 'INTERNAL_SERVER_ERROR'
        ? t('errors.unexpected')
        : requestErrorMessage(cause, t);
  if (error instanceof PaymentLinkError) {
    return t('debts.errors.paymentNotLinked', { reason: text });
  }
  return text;
}

/** Everything owed to a person (contact) or on one loan, for "Pagar a …". */
export async function loadLenderPaymentItems(
  target: LenderTarget,
  run: GqlRunner,
): Promise<ApiLenderPaymentItems> {
  const data = await run<{ lenderPaymentItems: ApiLenderPaymentItems }>(
    LENDER_PAYMENT_ITEMS_QUERY,
    target,
  );
  return data.lenderPaymentItems;
}

/**
 * Records one payment to a lender (`lenderPaymentInput` builds the input):
 * one expense movement, one debt payment per loan it reaches.
 */
export async function recordLenderPayment(
  input: Record<string, unknown>,
  run: GqlRunner,
): Promise<{ transactionId: string; debtIds: string[] }> {
  const data = await run<{
    recordLenderPayment: { transactionId: string; debtIds: string[] };
  }>(RECORD_LENDER_PAYMENT_MUTATION, { input });
  return data.recordLenderPayment;
}

/** What reopening a personal loan's payment frees, and who can receive it. */
export async function loadLenderReopenOptions(
  itemId: string,
  run: GqlRunner,
): Promise<ApiLenderReopenOptions> {
  const data = await run<{ lenderReopenOptions: ApiLenderReopenOptions }>(
    LENDER_REOPEN_OPTIONS_QUERY,
    { itemId },
  );
  return data.lenderReopenOptions;
}

/**
 * Reopens a personal loan's payment and moves its money
 * (`reopenLenderPaymentInput` builds the input).
 */
export async function reopenLenderPayment(
  input: Record<string, unknown>,
  run: GqlRunner,
): Promise<{ debtIds: string[]; moved: number; reopenedIds: string[] }> {
  const data = await run<{
    reopenLenderPayment: {
      debtIds: string[];
      moved: number;
      reopenedIds: string[];
    };
  }>(REOPEN_LENDER_PAYMENT_MUTATION, { input });
  return data.reopenLenderPayment;
}

/** Text for a failed lender payment, in the user's language. */
export function lenderPaymentErrorMessage(
  error: unknown,
  t: Translate,
): string {
  const key = lenderPaymentErrorKey(error);
  return key ? t(key) : debtErrorMessage(error, t);
}

export const DEBT_LENDER_QUERY = `query DebtLender($id: String!) { debt(id: $id) { id name loanType lenderName lenderContactId } }`;

/**
 * Who a loan's scheduled payment is paid to (Pagos): a personal loan's
 * lender target and name, or null for any other debt.
 */
export async function loadDebtLender(
  debtId: string,
  run: GqlRunner,
): Promise<{ target: LenderTarget; lenderName: string } | null> {
  const { debt } = await run<{
    debt: {
      id: string;
      name: string;
      loanType: LoanType | null;
      lenderName: string | null;
      lenderContactId: string | null;
    };
  }>(DEBT_LENDER_QUERY, { id: debtId });
  if (debt.loanType !== 'personal') return null;
  return {
    target: lenderTargetOf(debt),
    lenderName: debt.lenderName ?? debt.name,
  };
}
