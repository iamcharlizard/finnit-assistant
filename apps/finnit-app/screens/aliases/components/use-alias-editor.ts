import * as React from 'react';
import { useTranslations } from 'use-intl';

import { aliasErrorMessage, regexErrorOf, saveAlias, suggestAliasPattern } from '@finnit/core/aliases/api';
import {
  aliasFormErrorText,
  formOfAlias,
  hasErrors,
  newAliasForm,
  validateAliasForm,
  type AliasForm,
  type AliasFormErrors,
} from '@finnit/core/aliases/form';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAliasPreview } from './use-alias-preview';

/** Thrown by `save` when the form is not valid (its errors are on screen). */
export class AliasFormInvalid extends Error {}

/**
 * The state of an automatic name being created or edited (the web's
 * useAliasEditor): the form, its errors, the live preview and the AI
 * pattern suggestion (online only).
 */
export function useAliasEditor(alias: ApiMerchantAlias | null) {
  const l = useLocalizer();
  const tf = useTranslations('aliases.form');
  const gql = useGql();
  const [form, setForm] = React.useState<AliasForm>(() => (alias ? formOfAlias(alias) : newAliasForm()));
  const [errors, setErrors] = React.useState<AliasFormErrors>({});
  const [patternApiError, setPatternApiError] = React.useState<string | null>(null);
  const [suggesting, setSuggesting] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<string | null>(null);
  const preview = useAliasPreview(form, alias?.id ?? null);

  const update = React.useCallback((patch: Partial<AliasForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      if ('pattern' in patch || 'matchType' in patch) delete next.pattern;
      if ('displayName' in patch) delete next.displayName;
      if ('priority' in patch) delete next.priority;
      return next;
    });
    if ('pattern' in patch || 'matchType' in patch) setPatternApiError(null);
  }, []);

  // Examples for the AI: what the preview found.
  const examples = preview.status === 'ready' ? preview.preview.samples.slice(0, 10).map((s) => s.transactionId) : [];

  async function suggestPattern() {
    if (!examples.length) return;
    setSuggesting(true);
    setSuggestion(null);
    try {
      const found = await suggestAliasPattern(examples, gql);
      update({ matchType: found.matchType, pattern: found.pattern });
      setSuggestion(
        found.aiUnavailable ? tf('suggestion.noAi') : found.source === 'ai' ? found.explanation || tf('suggestion.ai') : tf('suggestion.heuristic'),
      );
    } catch (error) {
      setSuggestion(aliasErrorMessage(error, l.t));
    } finally {
      setSuggesting(false);
    }
  }

  /**
   * Validates and saves the rule. Throws AliasFormInvalid when the form has
   * errors (a regex the API refused goes under the pattern) and the API's
   * error otherwise.
   */
  async function save(): Promise<ApiMerchantAlias> {
    const found = validateAliasForm(form);
    setErrors(found);
    if (hasErrors(found)) throw new AliasFormInvalid();
    try {
      return await saveAlias(form, alias?.id ?? null, gql);
    } catch (error) {
      const regex = regexErrorOf(error);
      if (regex) {
        setPatternApiError(regex);
        throw new AliasFormInvalid();
      }
      throw error;
    }
  }

  const previewRegexError = preview.status === 'error' ? preview.regexError : null;
  return {
    form,
    update,
    preview,
    save,
    examples,
    suggesting,
    suggestion,
    suggestPattern,
    patternError: aliasFormErrorText(errors.pattern, l.t) ?? patternApiError ?? previewRegexError ?? undefined,
    displayNameError: aliasFormErrorText(errors.displayName, l.t),
    priorityError: aliasFormErrorText(errors.priority, l.t),
  };
}

export type AliasEditor = ReturnType<typeof useAliasEditor>;
