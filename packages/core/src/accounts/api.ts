import type { Translate } from '@finnit/core/i18n/translator';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import {
  buildCardInstallmentInput,
  validateCardInstallmentForm,
} from '@finnit/core/debts/card-installments';
import type { DayKey } from '@finnit/core/finance/dates';
import {
  buildCreateAccountInput,
  buildCreditTermsInput,
  msiRowToCardInstallmentForm,
  uniqueAccountName,
  type CreditTermsInput,
  type ManualAccountForm,
  type MetadataPatch,
  type TermsChange,
} from '@finnit/core/accounts/form';

/** Account mutations, run from client components through /api/graphql. */

export const CREATE_ACCOUNT_MUTATION = `mutation CreateAccount($input: CreateAccountInput!) { createAccount(input: $input) { id name } }`;

export const UPDATE_ACCOUNT_MUTATION = `mutation UpdateAccount($id: String!, $input: UpdateAccountInput!, $expectedVersion: Int) { updateAccount(id: $id, input: $input, expectedVersion: $expectedVersion) { id } }`;

export const SET_CREDIT_CARD_TERMS_MUTATION = `mutation SetCreditCardTerms($accountId: ID!, $input: CreditCardTermsInput!) { setCreditCardTerms(accountId: $accountId, input: $input) { id } }`;

const CREATE_CARD_PLAN_MUTATION = `mutation CreateCardPlan($input: CreateDebtInput!) { createDebt(input: $input) { id } }`;

export const REMOVE_CREDIT_CARD_TERMS_MUTATION = `mutation RemoveCreditCardTerms($accountId: ID!) { removeCreditCardTerms(accountId: $accountId) { id } }`;

import type { GqlRunner } from '@finnit/core/graphql/request';

export type { GqlRunner };

/** Adds an account to the total balance or leaves it out. */
export async function setAccountInTotal(
  accountId: string,
  includeInTotal: boolean,
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_ACCOUNT_MUTATION, {
    id: accountId,
    input: { includeInTotal },
  });
}

/** The API answers a repeated account name with Prisma's unique error. */
export function isDuplicateNameError(error: unknown): boolean {
  const message = (error as { message?: string } | null)?.message ?? '';
  return /unique constraint/i.test(message) && /name/i.test(message);
}

/** Tries this many names ("X", "X (2)", …) before giving up. */
const NAME_ATTEMPTS = 3;

export interface CreatedAccount {
  id: string;
  name: string;
  /** False when the account exists but its credit terms failed to save. */
  termsSaved: boolean;
  termsError?: unknown;
  /**
   * "Compras a meses en curso" that couldn't be saved (by name); they need
   * the card's terms, so all of them when the terms failed. Absent when
   * the form had none.
   */
  plansFailed?: string[];
}

/**
 * Creates a manual account with a name nobody else in the user's accounts
 * has, then (credit cards) its billing terms. The opening balance is
 * recorded by the API as an adjustment.
 */
export async function createManualAccount(
  form: ManualAccountForm,
  {
    baseName,
    existingNames,
    run,
    today,
  }: {
    baseName: string;
    existingNames: ReadonlyArray<string>;
    run: GqlRunner;
    /** The user's day: places the card's running purchases in installments. */
    today?: DayKey;
  },
): Promise<CreatedAccount> {
  const taken = [...existingNames];
  // Validate the terms before creating anything.
  const terms: CreditTermsInput | null =
    form.type === 'credit' ? buildCreditTermsInput(form) : null;

  let created: { id: string; name: string } | null = null;
  for (let attempt = 1; !created; attempt++) {
    const name = uniqueAccountName(baseName, taken);
    try {
      const data = await run<{ createAccount: { id: string; name: string } }>(
        CREATE_ACCOUNT_MUTATION,
        { input: buildCreateAccountInput(form, name) },
      );
      created = data.createAccount;
    } catch (error) {
      // Someone (another tab) took the name meanwhile: try the next one.
      if (!isDuplicateNameError(error) || attempt >= NAME_ATTEMPTS) throw error;
      taken.push(name);
    }
  }

  if (!terms) return { ...created, termsSaved: true };
  const rows = form.msiRows ?? [];
  const plans = (failed: string[]) =>
    rows.length > 0 ? { plansFailed: failed } : {};
  try {
    await run(SET_CREDIT_CARD_TERMS_MUTATION, {
      accountId: created.id,
      input: terms,
    });
  } catch (termsError) {
    return {
      ...created,
      termsSaved: false,
      termsError,
      ...plans(rows.map((r) => r.name.trim())),
    };
  }
  if (rows.length === 0) return { ...created, termsSaved: true };
  const plansFailed = today
    ? await createCardPlans(created.id, form, { terms, today, run })
    : rows.map((r) => r.name.trim());
  return { ...created, termsSaved: true, ...plans(plansFailed) };
}

/**
 * Creates a new card's "Compras a meses en curso" as card purchases in
 * installments with `cardBalance: 'included'` (the opening debt already
 * has what's left of them). Returns the names that failed.
 */
export async function createCardPlans(
  accountId: string,
  form: Pick<ManualAccountForm, 'msiRows'>,
  {
    terms,
    today,
    run,
  }: {
    terms: { statementDay: number; paymentDueDay?: number } | null;
    today: DayKey;
    run: GqlRunner;
  },
): Promise<string[]> {
  const failed: string[] = [];
  for (const row of form.msiRows ?? []) {
    const plan = msiRowToCardInstallmentForm(row, { accountId, terms, today });
    if (Object.keys(validateCardInstallmentForm(plan, { today })).length) {
      failed.push(plan.name);
      continue;
    }
    try {
      await run(CREATE_CARD_PLAN_MUTATION, {
        input: buildCardInstallmentInput(plan),
      });
    } catch {
      failed.push(plan.name);
    }
  }
  return failed;
}

/** Saves the edit dialog's changes: metadata first, then the credit terms. */
export async function saveAccountChanges(
  accountId: string,
  { metadata, terms }: { metadata: MetadataPatch | null; terms: TermsChange },
  run: GqlRunner,
): Promise<void> {
  if (metadata) {
    await run(UPDATE_ACCOUNT_MUTATION, {
      id: accountId,
      input: { metadata },
    });
  }
  if (terms?.kind === 'set') {
    await run(SET_CREDIT_CARD_TERMS_MUTATION, {
      accountId,
      input: terms.input,
    });
  } else if (terms?.kind === 'remove') {
    await run(REMOVE_CREDIT_CARD_TERMS_MUTATION, { accountId });
  }
}

export async function setAccountArchived(
  accountId: string,
  archived: boolean,
  run: GqlRunner,
): Promise<void> {
  await run(UPDATE_ACCOUNT_MUTATION, { id: accountId, input: { archived } });
}

export const SET_ACCOUNT_BALANCE_MUTATION = `mutation SetAccountBalance($input: SetAccountBalanceInput!) { setAccountBalance(input: $input) { id balanceCurrent } }`;

/**
 * The balance the API stores for what the user typed: the money in the
 * account, or (credit cards) what is owed, stored as a negative balance.
 */
export function balanceFromTyped(typed: number, isCredit: boolean): number {
  const cents = Math.round(typed * 100) / 100;
  return isCredit ? -cents : cents;
}

/** The adjustment a new balance makes (positive raises the balance). */
export function balanceDifference(current: number, target: number): number {
  return Math.round((target - current) * 100) / 100;
}

/** Sets the account's balance to the real one (the API records the difference). */
export async function setAccountBalance(
  accountId: string,
  { balance, description }: { balance: number; description?: string },
  run: GqlRunner,
): Promise<void> {
  await run(SET_ACCOUNT_BALANCE_MUTATION, {
    input: {
      accountId,
      balance,
      ...(description?.trim() && { description: description.trim() }),
    },
  });
}

/** API validation messages are English; show ours in the user's language. */
const MESSAGES: [RegExp, Parameters<Translate>[0]][] = [
  [/nickname must be/i, 'accounts.errors.nicknameLength'],
  [/hex color/i, 'accounts.errors.hex'],
  [/days of the month/i, 'accounts.errors.day'],
  [/interestRateAnnual/i, 'accounts.errors.rate'],
  [/unique constraint/i, 'accounts.errors.duplicateName'],
  [/account not found/i, 'accounts.errors.notFound'],
];

export function accountErrorMessage(error: unknown, t: Translate): string {
  const message = (error as { message?: string } | null)?.message ?? '';
  const known = MESSAGES.find(([pattern]) => pattern.test(message));
  if (known) return t(known[1]);
  const code = (error as { code?: string } | null)?.code;
  if (code === 'INTERNAL_SERVER_ERROR') return t('errors.unexpected');
  return requestErrorMessage(error, t);
}
