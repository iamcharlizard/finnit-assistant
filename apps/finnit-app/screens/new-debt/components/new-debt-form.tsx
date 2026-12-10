import * as React from 'react';
import { useRouter } from 'expo-router';

import { createOtherDebt, debtErrorMessage, saveCardInstallments, saveLoan } from '@finnit/core/debts/api';
import {
  askCardBalance,
  newCardInstallmentForm,
  validateCardInstallmentForm,
  withCardInstallmentChange,
  withScheduleRowChange,
  type CardInstallmentErrors,
  type CardInstallmentForm,
} from '@finnit/core/debts/card-installments';
import { bankLinkedAccountIds } from '@finnit/core/debts/card-plans';
import { hasErrors, newDebtForm, validateDebtForm, type DebtForm, type DebtFormErrors } from '@finnit/core/debts/form';
import {
  newLoanForm,
  validateLoanForm,
  withDefaultPaymentCategory,
  withLoanType,
  type LoanForm,
  type LoanFormErrors,
} from '@finnit/core/debts/loan-form';
import type { NewDebtFormResult } from '@finnit/core/debts/request';
import { LOAN_TYPES, NEW_DEBT_KINDS, type LoanFormType, type NewDebtKind } from '@finnit/core/debts/types';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { CardInstallmentFields } from '@/components/debts/card-installment-fields';
import { LoanFields } from '@/components/debts/loan-fields';
import { MergeSuggestion } from '@/components/debts/merge-suggestion';
import { OtherDebtFields } from '@/components/debts/other-debt-fields';
import { FormSheetScreen } from '@/components/shell/form-sheet';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { appHref } from '@/lib/nav/app-href';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { DebtKindPicker } from './debt-kind-picker';
import { useMergeCandidates } from './use-merge-candidates';

export type NewDebtParams = {
  kind?: string;
  account?: string;
  amount?: string;
  date?: string;
  name?: string;
  tx?: string;
  /** The bank's credit that returned the purchase (paso a meses). */
  reversal?: string;
};

const isLoanKind = (kind: string): kind is LoanFormType => (LOAN_TYPES as readonly string[]).includes(kind);

const isNewDebtKind = (kind: string | undefined): kind is NewDebtKind =>
  Boolean(kind) && (NEW_DEBT_KINDS as readonly string[]).includes(kind!);

/** Drops the errors of the fields a change touched. */
const clear = <T extends object>(set: React.Dispatch<React.SetStateAction<T>>, patch: object) =>
  set((current) => {
    const next = { ...current } as Record<string, unknown>;
    for (const key of Object.keys(patch)) delete next[key];
    return next as T;
  });

/** The new debt's kind, its fields and the save (loans may join one already registered). */
export function NewDebtForm({ data, params }: { data: NewDebtFormResult; params: NewDebtParams }) {
  const l = useLocalizer();
  const { t } = l;
  const router = useRouter();
  const gql = useGql();
  const today = todayKey();
  const accounts = React.useMemo(() => data.accounts.edges.map((e) => e.node), [data]);
  const categories = data.categories;

  const [kind, setKind] = React.useState<NewDebtKind>(isNewDebtKind(params.kind) ? params.kind : 'institutional');
  const [loan, setLoan] = React.useState<LoanForm>(() => withDefaultPaymentCategory(newLoanForm(undefined, today), categories));
  const [loanErrors, setLoanErrors] = React.useState<LoanFormErrors>({});
  const [card, setCard] = React.useState<CardInstallmentForm>(() =>
    withCardInstallmentChange(
      newCardInstallmentForm(today, {
        name: params.name,
        accountId: params.account,
        principal: params.amount,
        purchaseDate: params.date,
        purchaseTransactionId: params.tx,
        reversalTransactionId: params.reversal,
      }),
      {},
      { accounts, today },
    ),
  );
  const [cardErrors, setCardErrors] = React.useState<CardInstallmentErrors>({});
  // A manual card's running purchase: "¿Lo que falta ya está en el saldo?" must be answered.
  const linkedIds = React.useMemo(() => bankLinkedAccountIds(data.bankConnections), [data]);
  const askBalance = askCardBalance(card, linkedIds);
  const [balanceMissing, setBalanceMissing] = React.useState(false);
  const [other, setOther] = React.useState<DebtForm>(() => ({ ...newDebtForm(), kind: 'other' }));
  const [otherErrors, setOtherErrors] = React.useState<DebtFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  function pickKind(next: NewDebtKind) {
    setKind(next);
    setSubmitError(null);
    if (isLoanKind(next) && next !== loan.loanType) {
      setLoan(withDefaultPaymentCategory(withLoanType(loan, next), categories, loan.loanType));
    }
  }

  const mergeable = kind === 'purchase_financing' || kind === 'personal';
  const { candidates, mergeChoice, setMergeChoice, mergeInto } = useMergeCandidates(mergeable, loan);

  async function save(run: () => Promise<string>, name: string) {
    setSaving(true);
    setSubmitError(null);
    try {
      const id = await run();
      const joined = candidates.find((c) => c.id === mergeInto);
      toast.success(joined ? t('debts.merge.joined', { name: joined.name }) : t('debts.toasts.created', { name }));
      emitTransactionsChanged();
      requestWidgetSync();
      if (params.tx || params.reversal) router.back();
      else router.replace(appHref(`/planning/debts/${id}`));
    } catch (error) {
      setSubmitError(debtErrorMessage(error, t));
      setSaving(false);
    }
  }

  function submit() {
    if (kind === 'card_installments') {
      const found = validateCardInstallmentForm(card, { today });
      setCardErrors(found);
      const missing = askBalance && !card.cardBalance;
      setBalanceMissing(missing);
      const input = { ...card, cardBalance: askBalance ? card.cardBalance : null };
      if (!hasErrors(found) && !missing) void save(() => saveCardInstallments(input, gql), card.name.trim());
      return;
    }
    if (kind === 'other') {
      const found = validateDebtForm(other);
      setOtherErrors(found);
      if (!hasErrors(found)) void save(() => createOtherDebt(other, gql), other.name.trim());
      return;
    }
    const found = validateLoanForm(loan, { today, detectedPayments: 0 });
    setLoanErrors(found);
    if (!hasErrors(found)) void save(() => saveLoan(loan, null, gql, { mergeIntoDebtId: mergeInto }), loan.name.trim());
  }

  const errors = kind === 'card_installments' ? cardErrors : kind === 'other' ? otherErrors : loanErrors;
  const createLabel =
    kind === 'card_installments' ? t('debts.cardInstallments.create') : kind === 'other' ? t('debts.form.create') : t('debts.loan.create');

  return (
    <FormSheetScreen
      title={t('debts.newTitle')}
      description={t('debts.newDescription')}
      back={{ kind: 'close', label: t('common.close'), onPress: () => router.back() }}
      footer={
        <TwView className="flex-row gap-3">
          <Button variant="outline" label={t('common.cancel')} onPress={() => router.back()} disabled={saving} className="flex-1" />
          <Button label={saving ? t('debts.loan.saving') : createLabel} onPress={submit} disabled={saving} className="flex-1" />
        </TwView>
      }
    >
      <DebtKindPicker kind={kind} onChange={pickKind} />

      {kind === 'card_installments' ? (
        <CardInstallmentFields
          form={card}
          errors={cardErrors}
          update={(patch) => {
            setCard((current) => withCardInstallmentChange(current, patch, { accounts, today }));
            clear(setCardErrors, patch);
            if ('cardBalance' in patch) setBalanceMissing(false);
          }}
          updateRow={(index, patch) => {
            setCard((current) => withScheduleRowChange(current, index, patch, { accounts, today }));
            clear(setCardErrors, { schedule: null });
          }}
          accounts={accounts}
          today={today}
          askBalance={askBalance}
          balanceError={balanceMissing && askBalance ? t('debts.cardBalance.errors.required') : undefined}
        />
      ) : kind === 'other' ? (
        <OtherDebtFields
          form={other}
          errors={otherErrors}
          update={(patch) => {
            setOther((current) => ({ ...current, ...patch }));
            clear(setOtherErrors, patch);
          }}
          accounts={accounts}
        />
      ) : (
        <LoanFields
          form={loan}
          errors={loanErrors}
          update={(patch) => {
            setLoan((current) => ({ ...current, ...patch }));
            clear(setLoanErrors, patch);
          }}
          accounts={accounts}
          today={today}
          afterLender={
            mergeable ? <MergeSuggestion candidates={candidates} personal={kind === 'personal'} chosen={mergeChoice} onChoose={setMergeChoice} /> : null
          }
        />
      )}

      {hasErrors(errors) || (kind === 'card_installments' && askBalance && balanceMissing) ? (
        <Text accessibilityRole="alert" className="text-[13px] text-expense">
          {t('debts.loan.fixErrors')}
        </Text>
      ) : null}
      {submitError ? (
        <Text accessibilityRole="alert" className="text-[13px] text-expense">
          {submitError}
        </Text>
      ) : null}
    </FormSheetScreen>
  );
}
