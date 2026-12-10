'use client';

import * as React from 'react';

import { chargeWhenChoices } from '@finnit/core/debts/charge-due';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import {
  createOtherDebt,
  debtErrorMessage,
  loadLoanDraft,
  saveCardInstallments,
  saveLoan,
} from '@finnit/core/debts/api';
import {
  askCardBalance,
  newCardInstallmentForm,
  validateCardInstallmentForm,
  withCardInstallmentChange,
  withScheduleRowChange,
  type CardInstallmentErrors,
  type CardInstallmentForm,
  type CardInstallmentPrefill,
  type ScheduleRow,
} from '@finnit/core/debts/card-installments';
import { bankLinkedAccountIds } from '@finnit/core/debts/card-plans';
import { addsToBalanceByDefault } from '@finnit/core/debts/charge-form';
import {
  hasErrors,
  newDebtForm,
  validateDebtForm,
  type DebtForm,
  type DebtFormErrors,
} from '@finnit/core/debts/form';
import { clearFieldErrors } from '@finnit/core/debts/form-errors';
import {
  defaultPaymentCategoryId,
  formOfDraft,
  newLoanForm,
  validateLoanForm,
  withDefaultPaymentCategory,
  withLoanType,
  type LoanForm,
  type LoanFormErrors,
} from '@finnit/core/debts/loan-form';
import {
  BANK_LINKED_ACCOUNTS_QUERY,
  NEW_DEBT_FORM_QUERY,
  type BankLinkedAccountsResult,
  type NewDebtFormResult,
} from '@finnit/core/debts/request';
import {
  LOAN_TYPES,
  type ApiLoanDraft,
  type LoanFormType,
  type NewDebtKind,
} from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { useMergeCandidates } from './use-merge-candidates';

export const isLoanKind = (kind: NewDebtKind): kind is LoanFormType =>
  (LOAN_TYPES as readonly string[]).includes(kind);

const NO_ACCOUNTS: ApiAccount[] = [];
const NO_CATEGORIES: BudgetCategory[] = [];

/**
 * Everything "Nueva deuda" keeps: the kind, one form per kind (loan, card
 * purchase in installments, other debt) with its errors, the accounts and
 * categories (loaded when not given), the AI's draft of a recurring
 * suggestion, and saving. `submit` validates the current kind and saves it;
 * `onSaved` gets the new debt's id and name.
 */
export function useNewDebtForm({
  fingerprint,
  initialKind,
  cardPrefill,
  givenAccounts,
  givenCategories,
  today,
  onSaved,
}: {
  fingerprint: string | null;
  initialKind: NewDebtKind;
  cardPrefill?: CardInstallmentPrefill;
  givenAccounts?: ApiAccount[];
  givenCategories?: BudgetCategory[];
  today: DayKey;
  onSaved: (id: string, name: string) => void;
}) {
  const { t } = useLocalizer();
  const [loaded, setLoaded] = React.useState<NewDebtFormResult | null>(null);
  const accounts = React.useMemo(
    () =>
      givenAccounts ?? loaded?.accounts.edges.map((e) => e.node) ?? NO_ACCOUNTS,
    [givenAccounts, loaded],
  );
  const categories = givenCategories ?? loaded?.categories ?? NO_CATEGORIES;
  const [kind, setKind] = React.useState<NewDebtKind>(
    fingerprint ? 'institutional' : initialKind,
  );
  const [form, setForm] = React.useState<LoanForm>(() =>
    withDefaultPaymentCategory(
      newLoanForm(
        isLoanKind(initialKind) ? initialKind : 'institutional',
        today,
      ),
      categories,
    ),
  );
  const merge = useMergeCandidates(form, !fingerprint && isLoanKind(kind));
  const [cardForm, setCardForm] = React.useState<CardInstallmentForm>(() =>
    withCardInstallmentChange(
      newCardInstallmentForm(today, cardPrefill),
      {},
      { accounts, today },
    ),
  );
  const [cardErrors, setCardErrors] = React.useState<CardInstallmentErrors>({});
  // Cards a bank brings in (null until known): only manual ones ask
  // "¿Lo que falta ya está en el saldo de la tarjeta?".
  const [linkedIds, setLinkedIds] = React.useState<ReadonlySet<string> | null>(
    null,
  );
  const [balanceMissing, setBalanceMissing] = React.useState(false);
  const [otherForm, setOtherForm] = React.useState<DebtForm>(() => ({
    ...newDebtForm(),
    kind: 'other',
  }));
  const [otherErrors, setOtherErrors] = React.useState<DebtFormErrors>({});
  const [draft, setDraft] = React.useState<ApiLoanDraft | null>(null);
  const [loading, setLoading] = React.useState(Boolean(fingerprint));
  const [errors, setErrors] = React.useState<LoanFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (givenAccounts) return;
    let active = true;
    gql<NewDebtFormResult>(NEW_DEBT_FORM_QUERY)
      .then((data) => {
        if (!active) return;
        setLoaded(data);
        setLinkedIds(bankLinkedAccountIds(data.bankConnections));
        const all = data.accounts.edges.map((e) => e.node);
        // The billed installments follow the card's cut-offs.
        setCardForm((current) =>
          withCardInstallmentChange(current, {}, { accounts: all, today }),
        );
      })
      .catch((error: unknown) => {
        if (active) setSubmitError(debtErrorMessage(error, t));
      });
    return () => {
      active = false;
    };
  }, [givenAccounts, t, today]);

  React.useEffect(() => {
    if (!givenAccounts) return;
    let active = true;
    gql<BankLinkedAccountsResult>(BANK_LINKED_ACCOUNTS_QUERY)
      .then((data) => {
        if (active) setLinkedIds(bankLinkedAccountIds(data.bankConnections));
      })
      // Unknown: the question isn't asked (the API keeps the old behavior).
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [givenAccounts]);

  const askBalance = linkedIds !== null && askCardBalance(cardForm, linkedIds);

  React.useEffect(() => {
    if (!fingerprint) return;
    let active = true;
    loadLoanDraft(fingerprint, gql)
      .then((found) => {
        if (!active) return;
        setDraft(found);
        // Loans & Debts over the category the charges were guessed under.
        const draftForm = formOfDraft(found);
        const prefilled = {
          ...draftForm,
          depositAddsToBalance: addsToBalanceByDefault(
            draftForm.startDate,
            today,
          ),
        };
        const fallback = defaultPaymentCategoryId(
          categories,
          prefilled.loanType,
        );
        setForm(fallback ? { ...prefilled, categoryId: fallback } : prefilled);
      })
      .catch((error: unknown) => {
        if (active) setSubmitError(debtErrorMessage(error, t));
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [fingerprint, t, categories, today]);

  // Until the user decides, an old loan's money starts off the balance.
  const balanceChosen = React.useRef(false);

  function update(patch: Partial<LoanForm>) {
    // At months needs the lender's card: another way of lending drops it.
    if (
      patch.lendingMethod !== undefined &&
      !chargeWhenChoices(patch.lendingMethod).includes(form.when)
    )
      patch = { ...patch, when: 'none' };
    if (patch.depositAddsToBalance !== undefined) balanceChosen.current = true;
    else if (patch.startDate !== undefined && !balanceChosen.current)
      patch = {
        ...patch,
        depositAddsToBalance: addsToBalanceByDefault(patch.startDate, today),
      };
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => clearFieldErrors(current, patch));
  }

  function updateCard(patch: Partial<CardInstallmentForm>) {
    setCardForm((current) =>
      withCardInstallmentChange(current, patch, { accounts, today }),
    );
    setCardErrors((current) => clearFieldErrors(current, patch));
    if ('cardBalance' in patch) setBalanceMissing(false);
  }

  function updateCardRow(index: number, patch: Partial<ScheduleRow>) {
    setCardForm((current) =>
      withScheduleRowChange(current, index, patch, { accounts, today }),
    );
    setCardErrors((current) => clearFieldErrors(current, {}, ['schedule']));
  }

  function updateOther(patch: Partial<DebtForm>) {
    setOtherForm((current) => ({ ...current, ...patch }));
    setOtherErrors((current) =>
      clearFieldErrors(current, patch, 'startDate' in patch ? ['dueDate'] : []),
    );
  }

  function pickKind(next: NewDebtKind) {
    setKind(next);
    setSubmitError(null);
    if (isLoanKind(next) && next !== form.loanType) {
      setForm(
        withDefaultPaymentCategory(
          withLoanType(form, next),
          categories,
          form.loanType,
        ),
      );
    }
  }

  async function save(run: () => Promise<{ id: string; name: string }>) {
    setSaving(true);
    setSubmitError(null);
    try {
      const { id, name } = await run();
      onSaved(id, name);
    } catch (error) {
      setSubmitError(debtErrorMessage(error, t));
      setSaving(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (kind === 'card_installments') {
      const found = validateCardInstallmentForm(cardForm, { today });
      setCardErrors(found);
      const missing = askBalance && !cardForm.cardBalance;
      setBalanceMissing(missing);
      if (hasErrors(found) || missing) return;
      const name = cardForm.name.trim();
      const input = {
        ...cardForm,
        cardBalance: askBalance ? cardForm.cardBalance : null,
      };
      await save(async () => ({
        id: await saveCardInstallments(input, gql),
        name,
      }));
      return;
    }
    if (kind === 'other') {
      const found = validateDebtForm(otherForm);
      setOtherErrors(found);
      if (hasErrors(found)) return;
      const name = otherForm.name.trim();
      await save(async () => ({
        id: await createOtherDebt(otherForm, gql),
        name,
      }));
      return;
    }
    const found = validateLoanForm(form, {
      today,
      detectedPayments: draft?.paymentsDetected ?? 0,
    });
    setErrors(found);
    if (hasErrors(found)) return;
    const { mergeInto, candidates } = merge;
    await save(async () => {
      const id = await saveLoan(form, fingerprint, gql, {
        mergeIntoDebtId: mergeInto,
      });
      const joined = candidates.find((c) => c.id === mergeInto);
      return { id, name: joined?.name ?? form.name.trim() };
    });
  }

  const shownErrors =
    kind === 'card_installments'
      ? cardErrors
      : kind === 'other'
        ? otherErrors
        : errors;

  return {
    kind,
    pickKind,
    accounts,
    categories,
    loan: { form, errors, update },
    merge,
    card: {
      form: cardForm,
      errors: cardErrors,
      update: updateCard,
      askBalance,
      balanceMissing,
    },
    updateCardRow,
    other: { form: otherForm, errors: otherErrors, update: updateOther },
    draft,
    loading,
    saving,
    submitError,
    hasFieldErrors:
      hasErrors(shownErrors) ||
      (kind === 'card_installments' && balanceMissing),
    submit,
  };
}
