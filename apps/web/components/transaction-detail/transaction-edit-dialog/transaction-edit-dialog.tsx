'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { useAliasEditor } from '@/components/aliases/use-alias-editor';
import { aliasPatternGuess } from '@finnit/core/aliases/guess';
import {
  privateByRule,
  renameFormOf,
  validateRename,
  type NameSubject,
  type RenameForm,
} from '@finnit/core/categorize/rename';
import { todayKey } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import {
  accountOptions,
  categoryOptions,
} from '@finnit/core/new-entry/options';
import { shownSuggestion } from '@finnit/core/transaction-detail/edit';
import {
  validateDetailForm,
  type DetailForm,
} from '@finnit/core/transaction-detail/form';
import type { DetailCategory } from '@finnit/core/transaction-detail/types';
import type { EditRules } from '@finnit/core/transaction-detail/view';
import { AccountSection } from './sections/account-section';
import { CategorySection } from './sections/category-section';
import { NameSection } from './sections/name-section';
import { OwnDataFields } from './sections/own-data-fields';
import { RuleSection } from './sections/rule-section';
import { useDetailForm } from './use-detail-form';
import { useEditSave, type EditSaved } from './use-edit-save';
import { useSimilarCategory } from './use-similar-category';

/**
 * "Editar": everything the user can change on a movement, in one form.
 * Its name (own name, privacy, and an automatic name for the similar ones
 * in a section that opens right here), its category (with the one its
 * similar movements suggest, no AI), the fields the API lets it change
 * and its notes. Mounted while open, so it starts from the saved values.
 */
export function TransactionEditDialog({
  transactionId,
  version,
  loaded,
  initial,
  rules,
  subject,
  currency,
  accounts = [],
  categories,
  categoryKind,
  isTransfer,
  onClose,
  onSaved,
}: {
  transactionId: string;
  /** The movement's version when the detail loaded (edits made elsewhere since are a conflict). */
  version?: number | null;
  /** The movement as the detail loaded it (to tell an edit elsewhere from a derived change). */
  loaded?: Record<string, unknown> | null;
  initial: DetailForm;
  rules: EditRules;
  /** Its name as the name section sees it. */
  subject: NameSubject;
  currency: string;
  /** The accounts it can move to ("Cuenta"; a manual expense or income only). */
  accounts?: EntryAccount[];
  categories: DetailCategory[];
  categoryKind: 'expense' | 'income';
  isTransfer: boolean;
  onClose: () => void;
  onSaved: (saved: EditSaved) => void;
}) {
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tt = useTranslations('transaction');
  const tf = useTranslations('transaction.form');
  const locale = useLocale();
  const fromBank = !rules.merchant;
  const byRule = privateByRule(subject);

  const { form, update, errors, setErrors } = useDetailForm(initial);
  const [name, setName] = React.useState<RenameForm>(() =>
    renameFormOf(subject),
  );
  const [nameTooLong, setNameTooLong] = React.useState(false);
  const [makingRule, setMakingRule] = React.useState(false);
  const editor = useAliasEditor({ alias: null, exampleIds: [subject.id] });
  const { save, saving, submitError } = useEditSave({
    transactionId,
    version,
    loaded,
    initial,
    rules,
    subject,
    editor,
  });

  const options = React.useMemo(
    () => categoryOptions(categories, categoryKind, locale),
    [categories, categoryKind, locale],
  );
  const accountChoices = React.useMemo(
    () => accountOptions(accounts),
    [accounts],
  );
  const toAccount = accounts.find((a) => a.id === form.accountId);
  const moved =
    form.accountId !== initial.accountId && toAccount ? toAccount : null;
  const similar = useSimilarCategory(transactionId, rules.category);
  const suggestion = shownSuggestion(similar, form.categoryId, options);

  /** Opens the automatic-name section, prefilled from this movement. */
  function toggleRule() {
    if (!makingRule) {
      editor.update({
        matchType: 'contains',
        pattern: editor.form.pattern || aliasPatternGuess(subject.original),
        displayName: editor.form.displayName || name.displayName.trim(),
        isPrivate: name.isPrivate || byRule,
      });
    }
    setMakingRule((open) => !open);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const found = validateDetailForm(form, rules, todayKey());
    const badName = validateRename(name) !== null;
    setErrors(found);
    setNameTooLong(badName);
    if (Object.keys(found).length > 0 || badName) return;

    const saved = await save(form, name, makingRule);
    if (saved === 'conflict') exit.close(onClose);
    else if (saved !== 'failed') exit.after(onSaved)(saved);
  }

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
            <DialogTitle>{tt('editTitle')}</DialogTitle>
            <DialogDescription>
              {fromBank
                ? tt('editImported')
                : isTransfer
                  ? tt('editTransfer')
                  : tt('editDescription')}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            <NameSection
              subject={subject}
              name={name}
              onName={(patch) => {
                setName((n) => ({ ...n, ...patch }));
                if ('displayName' in patch) setNameTooLong(false);
              }}
              nameTooLong={nameTooLong}
              byRule={byRule}
            />
            <RuleSection
              open={makingRule}
              onToggle={toggleRule}
              disabled={saving}
              editor={editor}
              categories={categories}
              dropsOwnName={Boolean(
                name.displayName.trim() || subject.hasOwnAlias,
              )}
            />
            {rules.account && accountChoices.length > 1 ? (
              <AccountSection
                options={accountChoices}
                value={form.accountId}
                onChange={(accountId) =>
                  update({ accountId: accountId ?? initial.accountId })
                }
                from={accounts.find((a) => a.id === initial.accountId)}
                moved={moved}
                currency={currency}
              />
            ) : null}
            {rules.category ? (
              <CategorySection
                transactionId={transactionId}
                options={options}
                value={form.categoryId}
                onChange={(categoryId) => update({ categoryId })}
                suggestion={suggestion}
                typedName={() =>
                  name.displayName.trim() ||
                  (rules.merchant
                    ? form.merchantName.trim() || form.description.trim()
                    : '')
                }
                disabled={saving}
              />
            ) : null}
            <OwnDataFields
              form={form}
              rules={rules}
              errors={errors}
              currency={moved?.currency ?? currency}
              update={update}
            />
            {submitError ? (
              <p role="alert" className="text-sm text-expense">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving ? tf('saving') : tf('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
