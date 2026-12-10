import * as React from 'react';
import { useTranslations } from 'use-intl';

import { accountErrorMessage, saveAccountChanges } from '@finnit/core/accounts/api';
import { bankChoiceOf } from '@finnit/core/accounts/banks';
import {
  NICKNAME_MAX_LENGTH,
  buildMetadataPatch,
  buildTermsChange,
  editFormOf,
  previewColors,
  validateEdit,
  type AccountEditForm,
  type ErrorCode,
  type FormErrors,
} from '@finnit/core/accounts/form';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { AccountCardVisual } from '@/components/accounts/account-card-visual';
import { DesignEditor } from '@/components/accounts/design-editor';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { AccountDataFields } from './account-data-fields';
import { ArchiveAccountButton } from './archive-account-button';
import { CreditTermsFields } from './credit-terms-fields';

/**
 * "Editar cuenta" (the web's EditAccountDialog): name to show, design,
 * bank details (manual accounts), a card's limit and its cut-off and
 * payment days, and archive. Mounted while open, so it starts from the
 * saved values. Not for "Efectivo" (its look and name stay).
 */
export function EditAccountSheet({
  account,
  holderName,
  onClose,
  onSaved,
}: {
  account: AccountSummary;
  holderName: string;
  onClose: () => void;
  /** After saving or (un)archiving (it toasts that itself): refresh the data. */
  onSaved: (change?: { archived: boolean }) => void;
}) {
  const l = useLocalizer();
  const { t } = l;
  const tw = useTranslations('accounts.wizard');
  const gql = useGql();
  const initial = account.edit;
  const [form, setForm] = React.useState<AccountEditForm>(() => editFormOf(initial, bankChoiceOf(initial.bank)));
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const isCredit = initial.type === 'credit';
  const errorText = (code: ErrorCode | undefined) => (code ? t(`accounts.errors.${code}`) : undefined);

  function update(patch: Partial<AccountEditForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key];
      if ('bankChoice' in patch || 'bankOther' in patch) delete next.bank;
      return next;
    });
  }

  async function submit() {
    const found = validateEdit(form, initial);
    setErrors(found);
    if (Object.keys(found).length) return;
    const metadata = buildMetadataPatch(form, initial);
    const terms = buildTermsChange(form, initial);
    if (!metadata && !terms) {
      toast.info(t('accounts.toasts.noChanges'));
      return onClose();
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await saveAccountChanges(account.id, { metadata, terms }, gql);
      onSaved();
    } catch (error) {
      setSubmitError(accountErrorMessage(error, t));
      setSaving(false);
    }
  }

  const nickname = form.nickname.trim();
  const colors = previewColors(form.design);
  const preview: AccountSummary = {
    ...account,
    nickname: nickname || null,
    label: nickname || account.name,
    primaryColor: colors.primaryColor ?? null,
    secondaryColor: colors.secondaryColor ?? null,
  };

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={t('accounts.editDialog.title')}
      description={t('accounts.editDialog.description', { name: account.label })}
      closeLabel={t('common.close')}
      footer={
        <Button
          label={saving ? t('accounts.editDialog.saving') : t('accounts.editDialog.save')}
          disabled={saving}
          onPress={() => void submit()}
          className="w-full"
        />
      }
    >
      <SheetBody>
        <TwView className="gap-1">
          <Input
            label={tw('nickname')}
            value={form.nickname}
            maxLength={NICKNAME_MAX_LENGTH}
            autoComplete="off"
            placeholder={tw('nicknamePlaceholder')}
            onChangeText={(value) => update({ nickname: value })}
            error={errorText(errors.nickname)}
          />
          <Text className="px-1 text-xs text-on-surface-variant">
            {t('accounts.editDialog.originalName', { name: account.name })}
          </Text>
        </TwView>

        {initial.defaultCash ? null : (
          <TwView className="gap-3">
            <Text weight="bold" className="px-1 text-sm">
              {t('accounts.design.title')}
            </Text>
            <TwView className="self-center" style={{ width: '100%', maxWidth: 320 }} pointerEvents="none">
              <AccountCardVisual account={preview} holderName={holderName} />
            </TwView>
            <DesignEditor value={form.design} onChange={(design) => update({ design })} />
          </TwView>
        )}

        {initial.type !== 'cash' ? (
          <AccountDataFields
            account={account}
            form={form}
            errors={{
              bank: errorText(errors.bank),
              last4: errorText(errors.last4),
              creditLimit: errorText(errors.creditLimit),
            }}
            onChange={update}
          />
        ) : null}

        {isCredit ? (
          <CreditTermsFields
            form={form}
            errors={{
              statementDay: errorText(errors.statementDay),
              paymentDueDay: errorText(errors.paymentDueDay),
              interestRate: errorText(errors.interestRate),
            }}
            onChange={update}
          />
        ) : null}

        {submitError ? <Text className="text-sm text-expense">{submitError}</Text> : null}

        {initial.defaultCash ? (
          <Text className="px-1 text-xs text-on-surface-variant">{t('accounts.editDialog.defaultCashNote')}</Text>
        ) : (
          <ArchiveAccountButton
            accountId={account.id}
            label={account.label}
            archived={account.archived}
            disabled={saving}
            onDone={(archived) => onSaved({ archived })}
            onError={setSubmitError}
          />
        )}
      </SheetBody>
    </Sheet>
  );
}
