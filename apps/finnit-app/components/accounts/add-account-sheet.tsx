import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  accountErrorMessage,
  createManualAccount,
} from '@finnit/core/accounts/api';
import {
  CURRENCIES,
  MANUAL_ACCOUNT_TYPES,
  deriveAccountName,
  emptyManualAccountForm,
  hasBank,
  validateWizard,
  type Currency,
  type ErrorCode,
  type FormErrors,
  type ManualAccountForm,
  type ManualAccountType,
} from '@finnit/core/accounts/form';
import { todayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useCanConnectBank } from '@/lib/banks/bank-sync-available';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { AccountKindChoices } from './add-account/account-kind-choices';
import { BankFields } from './add-account/bank-fields';
import { CreditFields } from './add-account/credit-fields';

type Mode = 'choose' | 'manual';

/**
 * "Agregar cuenta": first the choice between connecting the bank (Syncfy's
 * flow, `onConnectBank`) and adding it by hand; then a manual debit, credit,
 * cash or savings account in one form (the web's wizard without the design
 * step: it keeps Finnit's look). With bank sync off for the platform it
 * goes straight to the form.
 */
export function AddAccountSheet({
  existingNames,
  onClose,
  onConnectBank,
  onCreated,
}: {
  existingNames: readonly string[];
  onClose: () => void;
  onConnectBank: () => void;
  onCreated: (accountId: string) => void;
}) {
  const l = useLocalizer();
  const t = useTranslations();
  const tw = useTranslations('accounts.wizard');
  const tc = useTranslations('accounts.addChoice');
  const gql = useGql();
  const canConnectBank = useCanConnectBank();
  const [chosen, setMode] = React.useState<Mode>('choose');
  const mode: Mode = canConnectBank ? chosen : 'manual';
  const [form, setForm] = React.useState<ManualAccountForm>(() => ({
    ...emptyManualAccountForm(),
    type: 'debit',
  }));
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  // "Compras a meses en curso": each row's problems show once creating was tried.
  const [msiTried, setMsiTried] = React.useState(false);

  const type = form.type ?? 'debit';
  const isCredit = type === 'credit';
  const err = (code: ErrorCode | undefined) =>
    code ? l.t(`accounts.errors.${code}`) : undefined;
  const update = (patch: Partial<ManualAccountForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors({});
  };

  const fields = { form, errors, update, err };

  async function submit() {
    const { errors: found } = validateWizard(form);
    setErrors(found);
    if (found.msi) setMsiTried(true);
    if (Object.keys(found).length) return;
    setSaving(true);
    setSubmitError(null);
    try {
      const typeLabel = l.t(`finance.accountTypes.${type}`);
      const created = await createManualAccount(form, {
        baseName: deriveAccountName(form, typeLabel),
        existingNames,
        run: gql,
        today: todayKey(),
      });
      // The card terms or its purchases in installments failing is not
      // worth stopping for: the account exists.
      if (created.plansFailed?.length) {
        toast.warning(l.t('accounts.toasts.plansFailed'), {
          description: tw('msi.plansFailed', { names: created.plansFailed.join(', ') }),
        });
      }
      emitTransactionsChanged();
      requestWidgetSync();
      onCreated(created.id);
    } catch (error) {
      setSubmitError(accountErrorMessage(error, l.t));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={tw('title')}
      description={mode === 'choose' ? tc('description') : tw('description')}
      closeLabel={t('common.close')}
      // Manual: always in view, right above the keyboard while typing.
      footer={
        mode === 'manual' ? (
          <TwView className="flex-row justify-end gap-2">
            {canConnectBank ? (
              <Button
                variant="outline"
                label={tw('back')}
                disabled={saving}
                onPress={() => setMode('choose')}
              />
            ) : null}
            <Button
              variant="secondary"
              label={saving ? tw('creating') : tw('create')}
              disabled={saving}
              onPress={() => void submit()}
            />
          </TwView>
        ) : undefined
      }
    >
      {mode === 'choose' ? (
        <AccountKindChoices
          onConnectBank={onConnectBank}
          onManual={() => setMode('manual')}
        />
      ) : (
        <SheetBody maxHeight={600}>
          <Select<ManualAccountType>
            label={tw('typeQuestion')}
            title={tw('typeQuestion')}
            value={type}
            options={MANUAL_ACCOUNT_TYPES.map((value) => ({
              value,
              label: tw(`types.${value}.title`),
              hint: tw(`types.${value}.hint`),
            }))}
            onValueChange={(value) => update({ type: value })}
            closeLabel={t('common.close')}
          />

          {hasBank(type) ? <BankFields {...fields} /> : null}

          <TwView className="gap-1">
            <Input
              label={tw('nickname')}
              placeholder={tw('nicknamePlaceholder')}
              value={form.nickname}
              onChangeText={(nickname) => update({ nickname })}
              error={err(errors.nickname)}
            />
            <Text className="px-1 text-xs text-on-surface-variant">
              {tw('nicknameHint')}
            </Text>
          </TwView>

          <TwView className="gap-1.5">
            <Text className="px-1 text-sm text-on-surface-variant">
              {tw('currency')}
            </Text>
            <Segmented<Currency>
              value={form.currency}
              options={CURRENCIES.map((value) => ({
                value,
                label: tw(`currencies.${value}`),
              }))}
              onValueChange={(currency) => update({ currency })}
              accessibilityLabel={tw('currency')}
            />
          </TwView>

          {isCredit ? (
            <CreditFields {...fields} showMsiErrors={msiTried} />
          ) : (
            <TwView className="gap-1">
              <MoneyInput
                label={tw('balance')}
                value={form.balance}
                onValueChange={(balance) => update({ balance })}
                currency={form.currency}
                error={err(errors.balance)}
              />
              <Text className="px-1 text-xs text-on-surface-variant">
                {tw('balanceHint')}
              </Text>
            </TwView>
          )}

          {submitError ? (
            <Text
              accessibilityRole="alert"
              className="text-[13px] text-expense"
            >
              {submitError}
            </Text>
          ) : null}
        </SheetBody>
      )}
    </Sheet>
  );
}
