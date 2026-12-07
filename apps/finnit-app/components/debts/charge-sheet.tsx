import * as React from 'react';
import { useTranslations } from 'use-intl';

import { budgetCategoryOptions } from '@finnit/core/budgets/options';
import type { BudgetCategory } from '@finnit/core/budgets/types';
import { addDebtCharge, debtErrorMessage, updateDebtCharge } from '@finnit/core/debts/api';
import {
  addsToBalanceByDefault,
  chargeFormOf,
  newChargeForm,
  validateChargeForm,
  type ChargeErrorCode,
  type ChargeForm,
  type ChargeFormErrors,
} from '@finnit/core/debts/charge-form';
import { hasErrors } from '@finnit/core/debts/form';
import { destinationOfMethod, type ApiDebt, type ApiDebtCharge, type LendingMethod } from '@finnit/core/debts/types';
import type { DayKey } from '@finnit/core/finance/dates';
import type { ApiAccount } from '@finnit/core/finance/types';
import { Button } from '@finnit/ui-native/components/ui/button';
import { DatePicker } from '@finnit/ui-native/components/ui/date-picker';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { LendingMethodSelect } from './lending-method-select';
import { ChargeDestinationFields } from './charge/charge-destination-fields';
import { ChargeTermsFields } from './charge/charge-terms-fields';

/**
 * The web's ChargeDialog: a purchase of a purchase financing, or an amount
 * of a personal loan — added, or edited (the first one too). Its own
 * installments, interest (total or rate + VAT), those already paid, the
 * first due date, and for personal loans how it was lent and whether the
 * money reached an account. Mounted while open.
 */
export function ChargeSheet({
  debt,
  charge,
  accounts,
  categories,
  today,
  editedPayments = false,
  onClose,
  onSaved,
}: {
  debt: ApiDebt;
  /** Editing this one; none = adding. */
  charge?: ApiDebtCharge;
  /** Some open payment of it was changed by hand: new terms would drop that. */
  editedPayments?: boolean;
  accounts: ApiAccount[];
  categories: BudgetCategory[];
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  const tf = useTranslations('debts.charge');
  const { t, locale } = useLocalizer();
  const gql = useGql();
  const purchase = debt.loanType === 'purchase_financing';
  const personal = debt.loanType === 'personal';
  const [form, setForm] = React.useState<ChargeForm>(() => (charge ? chargeFormOf(charge, debt) : newChargeForm(debt, today)));
  const [errors, setErrors] = React.useState<ChargeFormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  // Until the user decides, old money starts off the balance (spent).
  const balanceChosen = React.useRef(Boolean(charge));

  const errorText = (code: ChargeErrorCode | undefined) => (code ? t(`debts.chargeValidation.${code}`) : undefined);
  const categoryItems = React.useMemo(
    () =>
      budgetCategoryOptions(categories, locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    [categories, locale],
  );

  function update(patch: Partial<ChargeForm>) {
    if (patch.depositAddsToBalance !== undefined) balanceChosen.current = true;
    else if (patch.date !== undefined && !balanceChosen.current) {
      patch = { ...patch, depositAddsToBalance: addsToBalanceByDefault(patch.date, today) };
    }
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key as keyof ChargeForm];
      return next;
    });
  }

  const section = { form, errors, update, errorText };

  // Their card decides the destination (a purchase) and allows "A meses".
  function setMethod(lendingMethod: LendingMethod | '') {
    update({
      lendingMethod,
      ...(lendingMethod && { destination: destinationOfMethod(lendingMethod) }),
      ...(form.when === 'months' && lendingMethod !== 'credit_card' && { when: 'none' as const }),
    });
  }

  async function save() {
    const found = validateChargeForm(form, { today, needsInstallments: purchase });
    setErrors(found);
    if (hasErrors(found)) return;
    setSaving(true);
    setSubmitError(null);
    try {
      if (charge) await updateDebtCharge(form, charge.id, gql);
      else await addDebtCharge(form, debt.id, gql);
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
      title={charge ? tf(purchase ? 'editPurchaseTitle' : 'editTitle') : tf(purchase ? 'purchaseTitle' : 'title')}
      description={
        charge
          ? tf('editDescription', { name: debt.name })
          : purchase
            ? tf('purchaseDescription', { name: debt.name })
            : tf('description', { name: debt.name })
      }
      closeLabel={t('common.close')}
      footer={<Button label={saving ? tf('saving') : charge ? tf('save') : tf('submit')} onPress={() => void save()} disabled={saving} className="w-full" />}
    >
      <SheetBody>
        {editedPayments ? (
          <Text accessibilityRole="alert" className="rounded-input bg-highlight-10 p-3 text-sm">
            {t('debts.chargeSchedule.termsWarning')}
          </Text>
        ) : null}
        <Input
          label={tf('descriptionLabel')}
          value={form.description}
          maxLength={200}
          placeholder={purchase ? tf('purchasePlaceholder') : tf('placeholder')}
          onChangeText={(description) => update({ description })}
        />
        <MoneyInput
          label={purchase ? tf('purchaseAmount') : tf('amount')}
          value={form.principal}
          onValueChange={(principal) => update({ principal })}
          error={errorText(errors.principal)}
        />
        <DatePicker
          label={tf('date')}
          value={form.date || undefined}
          onChange={(day) => update({ date: day ?? '' })}
          max={today}
          locale={locale}
          error={errorText(errors.date)}
          closeLabel={t('common.close')}
        />
        {personal ? <LendingMethodSelect value={form.lendingMethod} onChange={setMethod} /> : null}
        <ChargeTermsFields {...section} debt={debt} />
        <Select
          label={tf('purpose')}
          title={tf('purpose')}
          options={categoryItems}
          value={form.purposeCategoryId || null}
          onValueChange={(purposeCategoryId) => update({ purposeCategoryId })}
          placeholder={tf('purposePlaceholder')}
          searchable
          searchPlaceholder={tf('purposeSearch')}
          emptyLabel={tf('noResults')}
          closeLabel={t('common.close')}
        />
        <ChargeDestinationFields {...section} accounts={accounts} />
        {submitError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
