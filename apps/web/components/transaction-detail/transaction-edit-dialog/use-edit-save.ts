'use client';

import * as React from 'react';

import {
  AliasFormInvalid,
  type AliasEditor,
} from '@/components/aliases/use-alias-editor';
import {
  isConflictReloaded,
  useConflictGuard,
} from '@/hooks/use-conflict-guard';
import { aliasErrorMessage } from '@finnit/core/aliases/api';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import {
  renameChanged,
  renameInput,
  type NameSubject,
  type RenameForm,
} from '@finnit/core/categorize/rename';
import {
  SET_ALIAS_MUTATION,
  transactionErrorMessage,
  updateTransaction,
} from '@finnit/core/transaction-detail/api';
import { ownNameUpdate } from '@finnit/core/transaction-detail/edit';
import {
  buildUpdateInput,
  type DetailForm,
} from '@finnit/core/transaction-detail/form';
import type { EditRules } from '@finnit/core/transaction-detail/view';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

export interface EditSaved {
  /** False when nothing was different. */
  changed: boolean;
  /** An automatic name was created for the similar movements. */
  rule: ApiMerchantAlias | null;
}

/**
 * Saves "Editar" in its order: the automatic name (with this movement's
 * category), the movement's own fields, then its own name and privacy.
 */
export function useEditSave({
  transactionId,
  version,
  loaded,
  initial,
  rules,
  subject,
  editor,
}: {
  transactionId: string;
  version?: number | null;
  loaded?: Record<string, unknown> | null;
  initial: DetailForm;
  rules: EditRules;
  subject: NameSubject;
  editor: AliasEditor;
}) {
  const { t } = useLocalizer();
  const [saving, setSaving] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  // A rule already created by a save that failed later: not created twice.
  const createdRule = React.useRef<ApiMerchantAlias | null>(null);
  const guard = useConflictGuard('Transaction', transactionId, version, loaded);

  /** What was saved, or why not ("conflict": the user kept the other version). */
  async function save(
    form: DetailForm,
    name: RenameForm,
    makingRule: boolean,
  ): Promise<EditSaved | 'failed' | 'conflict'> {
    setSaving(true);
    setSubmitError(null);
    try {
      // 1. The automatic name, with this movement's category.
      let rule = createdRule.current;
      if (makingRule && !rule) {
        // The new rule names this movement: that change is this save's,
        // not someone else's (the movement's own fields go next).
        rule = await guard.own(() =>
          editor.save({
            categoryId: form.categoryId || undefined,
          }),
        );
        createdRule.current = rule;
      }
      // 2. The movement's own fields.
      const input = buildUpdateInput(form, initial, rules);
      if (input)
        await guard((run) => updateTransaction(transactionId, input, run));
      // 3. Its own name and privacy.
      const own = ownNameUpdate({
        ruleCreated: rule !== null,
        hasOwnAlias: subject.hasOwnAlias,
        changed: renameChanged(subject, name),
        input: renameInput(name),
      });
      if (own) {
        await gql(SET_ALIAS_MUTATION, { id: transactionId, input: own });
      }
      return { changed: Boolean(rule || input || own), rule };
    } catch (error) {
      if (isConflictReloaded(error)) return 'conflict';
      if (!(error instanceof AliasFormInvalid)) {
        setSubmitError(
          makingRule && !createdRule.current
            ? aliasErrorMessage(error, t)
            : transactionErrorMessage(error, t),
        );
      }
      setSaving(false);
      return 'failed';
    }
  }

  return { save, saving, submitError };
}
