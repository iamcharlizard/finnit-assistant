'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';
import { Input } from '@finnit/ui/components/ui/input';
import { SwitchField } from '@finnit/ui/components/ui/switch-field';

import {
  accountErrorMessage,
  saveAccountChanges,
  setAccountInTotal,
} from '@finnit/core/accounts/api';
import { bankChoiceOf } from '@finnit/core/accounts/banks';
import {
  NICKNAME_MAX_LENGTH,
  buildMetadataPatch,
  buildTermsChange,
  editFormOf,
  validateEdit,
  type AccountEditForm,
  type ErrorCode,
  type FormErrors,
} from '@finnit/core/accounts/form';
import { cardPreview, type AccountSummary } from '@finnit/core/accounts/view';
import { useLocalizer } from '@/lib/i18n/client';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { CreditTermsFields } from './credit-terms-fields';
import { EditAccountDataSection } from './edit-account-data-section';
import { EditAccountFooter } from './edit-account-footer';
import { WizardDesignStep } from './wizard-design-step';

/**
 * Nickname, design, bank details (manual accounts only), credit terms and
 * archive. Mounted while open, so it starts from the saved values.
 */
export function EditAccountDialog({
  account,
  holderName,
  onClose,
  onSaved,
}: {
  account: AccountSummary;
  holderName: string;
  onClose: () => void;
  /** After saving or (un)archiving: refresh the data. */
  onSaved: (change?: { archived: boolean }) => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const l = useLocalizer();
  const { t } = l;
  const tw = useTranslations('accounts.wizard');
  const initial = account.edit;
  const [form, setForm] = React.useState<AccountEditForm>(() =>
    editFormOf(initial, bankChoiceOf(initial.bank)),
  );
  const [errors, setErrors] = React.useState<FormErrors>({});
  const initialInTotal = initial.includeInTotal !== false;
  const [inTotal, setInTotal] = React.useState(initialInTotal);
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const editableBank = !initial.linked && initial.type !== 'cash';
  const isCredit = initial.type === 'credit';
  const errorText = (code: ErrorCode | undefined) =>
    code ? t(`accounts.errors.${code}`) : undefined;

  function update(patch: Partial<AccountEditForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key];
      if ('bankChoice' in patch || 'bankOther' in patch) delete next.bank;
      return next;
    });
  }

  const guard = useConflictGuard('Account', account.id, account.version, {
    // The account's own fields under the API's names (the balance isn't one).
    name: account.name,
    archived: account.archived,
    includeInTotal: account.includedInTotal,
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateEdit(form, initial);
    setErrors(found);
    if (Object.keys(found).length) return;

    const metadata = buildMetadataPatch(form, initial);
    const terms = buildTermsChange(form, initial);
    const totalChanged = inTotal !== initialInTotal;
    if (!metadata && !terms && !totalChanged) {
      exit.close(onClose);
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await guard(async (run) => {
        if (totalChanged) await setAccountInTotal(account.id, inTotal, run);
        if (metadata || terms) {
          await saveAccountChanges(account.id, { metadata, terms }, run);
        }
      });
      exit.after(onSaved)();
    } catch (error) {
      if (isConflictReloaded(error)) return exit.close(onClose);
      setSubmitError(accountErrorMessage(error, t));
    } finally {
      setSaving(false);
    }
  }

  const nickname = form.nickname.trim();
  const preview = {
    ...cardPreview(
      {
        type: account.type,
        label: nickname || account.name,
        nickname: nickname || null,
        bankName: account.bankName ?? (nickname || account.name),
        last4: account.last4,
        balance: 0,
        currency: account.currency,
      },
      l,
    ),
    // The account's own look and balance text, as in the list.
    balance: account.balance,
    variant: account.variant,
  };

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-xl"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('accounts.editDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('accounts.editDialog.description', { name: account.label })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1">
            <Input
              label={tw('nickname')}
              value={form.nickname}
              maxLength={NICKNAME_MAX_LENGTH}
              autoComplete="off"
              placeholder={tw('nicknamePlaceholder')}
              onChange={(e) => update({ nickname: e.target.value })}
              error={errorText(errors.nickname)}
            />
            <p className="px-1 text-xs text-on-surface-variant">
              {t('accounts.editDialog.originalName', { name: account.name })}
            </p>
          </div>

          <SwitchField
            id="edit-account-in-total"
            label={t('accounts.inTotal.label')}
            hint={t('accounts.inTotal.hint')}
            checked={inTotal}
            onCheckedChange={setInTotal}
            disabled={saving}
          />

          {/* "Efectivo" always has the neutral look. */}
          {initial.defaultCash ? null : (
            <section className="flex flex-col gap-3">
              <h3 className="text-sm font-medium text-on-background">
                {t('accounts.design.title')}
              </h3>
              <WizardDesignStep
                preview={preview}
                design={form.design}
                onChange={(design) => update({ design })}
                holderName={holderName}
              />
            </section>
          )}

          {initial.type !== 'cash' ? (
            <EditAccountDataSection
              account={account}
              form={form}
              editable={editableBank}
              isCredit={isCredit}
              errors={{
                bank: errorText(errors.bank),
                last4: errorText(errors.last4),
                creditLimit: errorText(errors.creditLimit),
              }}
              onChange={update}
            />
          ) : null}

          {isCredit ? (
            <section className="flex flex-col gap-3">
              <SwitchField
                id="edit-account-terms"
                label={t('accounts.editDialog.hasTerms')}
                hint={t('accounts.editDialog.hasTermsHint')}
                checked={form.hasTerms}
                onCheckedChange={(hasTerms) => update({ hasTerms })}
              />
              {form.hasTerms ? (
                <CreditTermsFields
                  value={form}
                  onChange={update}
                  errors={{
                    statementDay: errorText(errors.statementDay),
                    paymentDueDay: errorText(errors.paymentDueDay),
                    interestRate: errorText(errors.interestRate),
                  }}
                />
              ) : null}
            </section>
          ) : null}

          {submitError ? (
            <p role="alert" className="text-[13px] text-expense">
              {submitError}
            </p>
          ) : null}

          <EditAccountFooter
            account={account}
            defaultCash={initial.defaultCash}
            saving={saving}
            onArchived={(archived) => exit.after(onSaved)({ archived })}
            onError={setSubmitError}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
