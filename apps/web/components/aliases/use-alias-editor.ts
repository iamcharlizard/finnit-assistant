'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { useAliasPreview } from '@/hooks/use-alias-preview';
import {
  aliasErrorMessage,
  regexErrorOf,
  saveAlias,
  suggestAliasPattern,
} from '@finnit/core/aliases/api';
import {
  DISPLAY_NAME_MAX,
  PATTERN_MAX,
  PRIORITY_MAX,
  PRIORITY_MIN,
  formOfAlias,
  hasErrors,
  newAliasForm,
  validateAliasForm,
  type AliasForm,
  type AliasFormErrorCode,
  type AliasFormErrors,
} from '@finnit/core/aliases/form';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { useConflictGuard } from '@/hooks/use-conflict-guard';

/** Thrown by `save` when the form is not valid (its errors are on screen). */
export class AliasFormInvalid extends Error {}

/**
 * The state of an automatic name (alias rule) being created or edited: the
 * form, its errors, the live preview and the AI pattern suggestion. Used
 * by the rule dialog and by the movement's editor (as a section).
 */
export function useAliasEditor({
  alias,
  initial,
  exampleIds,
}: {
  /** Null to create one. */
  alias: ApiMerchantAlias | null;
  /** Starting values for a new one (e.g. made from a movement). */
  initial?: Partial<AliasForm>;
  /** Movements the AI uses as examples ("Sugerir con IA"). */
  exampleIds?: string[];
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('aliases.form');
  const [form, setForm] = React.useState<AliasForm>(() =>
    alias ? formOfAlias(alias) : newAliasForm(initial),
  );
  const [errors, setErrors] = React.useState<AliasFormErrors>({});
  const [patternApiError, setPatternApiError] = React.useState<string | null>(
    null,
  );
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

  // Examples for the AI: the movements given, else what the preview found.
  const examples = exampleIds?.length
    ? exampleIds
    : preview.status === 'ready'
      ? preview.preview.samples.slice(0, 10).map((s) => s.transactionId)
      : [];

  const guard = useConflictGuard(
    'MerchantAlias',
    alias?.id ?? null,
    alias?.version,
    alias as Record<string, unknown> | null,
  );

  /** Asks the API (AI first) for a pattern that covers the example movements. */
  async function suggestPattern() {
    if (!examples.length) return;
    setSuggesting(true);
    setSuggestion(null);
    try {
      const found = await suggestAliasPattern(examples, gql);
      update({ matchType: found.matchType, pattern: found.pattern });
      setSuggestion(
        found.aiUnavailable
          ? tf('suggestion.noAi')
          : found.source === 'ai'
            ? found.explanation || tf('suggestion.ai')
            : tf('suggestion.heuristic'),
      );
    } catch (error) {
      setSuggestion(aliasErrorMessage(error, t));
    } finally {
      setSuggesting(false);
    }
  }

  /**
   * Validates and saves the rule (with `patch` applied, e.g. the movement's
   * category). Throws AliasFormInvalid when the form has errors and the
   * API's error otherwise; a regex error goes under the pattern.
   */
  async function save(patch: Partial<AliasForm> = {}) {
    const values = { ...form, ...patch };
    const found = validateAliasForm(values);
    setErrors(found);
    if (hasErrors(found)) throw new AliasFormInvalid();
    try {
      return await guard((run) => saveAlias(values, alias?.id ?? null, run));
    } catch (error) {
      const regex = regexErrorOf(error);
      if (regex) {
        setPatternApiError(regex);
        throw new AliasFormInvalid();
      }
      throw error;
    }
  }

  const errorText = (code: AliasFormErrorCode | undefined) => {
    if (!code) return undefined;
    if (code === 'patternTooLong') {
      return t('aliases.validation.patternTooLong', { max: PATTERN_MAX });
    }
    if (code === 'displayNameTooLong') {
      return t('aliases.validation.displayNameTooLong', {
        max: DISPLAY_NAME_MAX,
      });
    }
    if (code === 'priority') {
      return t('aliases.validation.priority', {
        min: PRIORITY_MIN,
        max: PRIORITY_MAX,
      });
    }
    return t(`aliases.validation.${code}`);
  };

  // The API's regex message (from the preview or the save) goes under the field.
  const previewRegexError =
    preview.status === 'error' ? preview.regexError : null;
  const patternError =
    errorText(errors.pattern) ??
    patternApiError ??
    previewRegexError ??
    undefined;

  return {
    form,
    update,
    preview,
    save,
    examples,
    suggesting,
    suggestion,
    suggestPattern,
    patternError,
    displayNameError: errorText(errors.displayName),
    priorityError: errorText(errors.priority),
  };
}

export type AliasEditor = ReturnType<typeof useAliasEditor>;
