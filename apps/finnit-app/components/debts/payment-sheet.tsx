import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Info } from 'lucide-react-native';

import type { BudgetCategory } from '@finnit/core/budgets/types';
import { previewAllocation, type PaymentSurplus, type PendingPayment } from '@finnit/core/debts/allocation';
import { debtErrorMessage, registerDebtPayment } from '@finnit/core/debts/api';
import {
  buildPaymentMovement,
  hasErrors,
  newPaymentForm,
  paymentMode,
  paymentSources,
  validatePaymentForm,
  type PaymentForm,
  type PaymentFormErrors,
} from '@finnit/core/debts/form';
import { linkLoanPayment } from '@finnit/core/debts/links';
import type { ApiDebt } from '@finnit/core/debts/types';
import { accountLabel } from '@finnit/core/finance/accounts';
import type { DayKey } from '@finnit/core/finance/dates';
import { DEFAULT_CURRENCY, formatMoney, roundCents } from '@finnit/core/finance/money';
import type { ApiAccount } from '@finnit/core/finance/types';
import { parseAmount } from '@finnit/core/new-entry/form';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

import { ExpensePicker } from '@/components/loan-links/expense-picker';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { AllocationPicker } from './payment/allocation-picker';
import { PaymentFields } from './payment/payment-fields';
import { PaymentNote } from './payment/payment-note';

/**
 * The web's PaymentDialog: a payment of a loan (an expense, or a transfer
 * to its linked card). With `installment` it pays that scheduled payment,
 * or links an expense already recorded ("Gasto existente"). Purchase
 * financing and personal loans pick the pending payments it covers
 * (`pending`; none = a payment to the balance) and see what falls short or
 * is left over before saving. Mounted while open.
 */
export function PaymentSheet({
  debt,
  remainingLabel,
  installment,
  pending,
  accounts,
  categories,
  today,
  onClose,
  onSaved,
}: {
  debt: ApiDebt;
  remainingLabel: string;
  installment?: { occurrenceId: string; amount: number; dateLabel: string; amountLabel: string };
  pending?: PendingPayment[];
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  const tf = useTranslations('debts.payment');
  const tl = useTranslations('debts.links');
  const { t, locale } = useLocalizer();
  const gql = useGql();
  const mode = React.useMemo(() => paymentMode(debt, accounts), [debt, accounts]);
  const sources = React.useMemo(() => paymentSources(mode, accounts), [mode, accounts]);
  const allocating = Boolean(pending) && mode.kind === 'expense';

  const [linking, setLinking] = React.useState(false);
  const [linkedId, setLinkedId] = React.useState<string | null>(null);
  const [chosen, setChosen] = React.useState<string[]>(() =>
    pending ? (installment ? [installment.occurrenceId] : pending.slice(0, 1).map((p) => p.occurrenceId)) : [],
  );
  const [surplus, setSurplus] = React.useState<PaymentSurplus>('next');
  const [amountTyped, setAmountTyped] = React.useState(false);
  const chosenDue = (ids: string[]) =>
    roundCents((pending ?? []).filter((p) => ids.includes(p.occurrenceId)).reduce((sum, p) => sum + p.due, 0));
  const [form, setForm] = React.useState<PaymentForm>(() =>
    newPaymentForm(
      pending && chosen.length > 0
        ? { ...debt, minPaymentAmount: chosenDue(chosen) }
        : installment
          ? { ...debt, minPaymentAmount: installment.amount }
          : debt.installmentAmount != null
            ? { ...debt, minPaymentAmount: debt.installmentAmount }
            : debt,
      { today, accountId: sources.length === 1 ? sources[0]!.id : '' },
    ),
  );
  const [errors, setErrors] = React.useState<PaymentFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  const amount = parseAmount(form.amount);
  const preview = allocating && amount !== null ? previewAllocation(amount, pending!, chosen, surplus) : null;

  function update(patch: Partial<PaymentForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof PaymentForm];
      return next;
    });
  }

  function toggle(id: string, on: boolean) {
    const ids = on ? [...chosen, id] : chosen.filter((other) => other !== id);
    setChosen(ids);
    if (!amountTyped && ids.length > 0) update({ amount: String(chosenDue(ids)) });
  }

  async function save() {
    if (linking) {
      if (!installment || !linkedId) return;
      setSaving(true);
      setSubmitError(null);
      try {
        await linkLoanPayment(installment.occurrenceId, linkedId, gql);
        onSaved();
      } catch (error) {
        setSubmitError(debtErrorMessage(error, t));
        setSaving(false);
      }
      return;
    }
    const found = validatePaymentForm(form, { remaining: debt.remainingBalance, today });
    setErrors(found);
    const account = sources.find((a) => a.id === form.accountId);
    if (hasErrors(found) || !account) return;
    setSaving(true);
    setSubmitError(null);
    try {
      await registerDebtPayment(
        debt.id,
        buildPaymentMovement(form, { debt, mode, account, description: tf('movementDescription', { name: debt.name }) }),
        gql,
        allocating ? { occurrenceIds: chosen, surplus } : { occurrenceId: installment?.occurrenceId },
      );
      onSaved();
    } catch (error) {
      setSubmitError(debtErrorMessage(error, t));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={tf('title')}
      description={tf('description', { name: debt.name, amount: remainingLabel })}
      closeLabel={t('common.close')}
      footer={
        linking ? (
          <Button label={saving ? tl('saving') : tl('expense.submit')} onPress={() => void save()} disabled={saving || !linkedId} className="w-full" />
        ) : (
          <Button label={saving ? tf('saving') : tf('submit')} onPress={() => void save()} disabled={saving || sources.length === 0} className="w-full" />
        )
      }
    >
      <SheetBody>
        {installment ? (
          <ToggleGroup
            options={[
              { value: 'new', label: tl('mode.new') },
              { value: 'existing', label: tl('mode.existing') },
            ]}
            value={linking ? 'existing' : 'new'}
            onValueChange={(value) => {
              setLinking(value === 'existing');
              setSubmitError(null);
            }}
            accessibilityLabel={tl('mode.label')}
          />
        ) : null}

        {linking && installment ? (
          <>
            <Text className="text-sm text-on-surface-variant">
              {tl('expense.description', { date: installment.dateLabel, amount: installment.amountLabel })}
            </Text>
            <ExpensePicker occurrenceId={installment.occurrenceId} today={today} value={linkedId} onChange={setLinkedId} />
          </>
        ) : (
          <>
            {mode.kind === 'transfer' ? (
              <PaymentNote icon={Info}>{tf('transferNote', { card: accountLabel(mode.card) })}</PaymentNote>
            ) : null}

            {allocating && pending!.length > 0 ? (
              <AllocationPicker
                pending={pending!}
                chosen={chosen}
                onToggle={toggle}
                preview={preview}
                surplus={surplus}
                onSurplusChange={setSurplus}
                money={money}
              />
            ) : null}

            <PaymentFields
              form={form}
              errors={errors}
              update={update}
              onAmountTyped={() => setAmountTyped(true)}
              mode={mode}
              sources={sources}
              categories={categories}
              today={today}
            />
          </>
        )}
        {submitError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
