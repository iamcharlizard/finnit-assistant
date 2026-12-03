'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { History, Loader2, Sparkles } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';

import type { PickerOption } from '@finnit/core/new-entry/options';
import {
  suggestCategoryWithAi,
  transactionErrorMessage,
} from '@finnit/core/transaction-detail/api';
import type { shownSuggestion } from '@finnit/core/transaction-detail/edit';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * "Categoría": the picker, the AI's pick on request and the pill with the
 * category its similar movements have (no AI).
 */
export function CategorySection({
  transactionId,
  options,
  value,
  onChange,
  suggestion,
  typedName,
  disabled,
}: {
  transactionId: string;
  options: PickerOption[];
  value: string;
  onChange: (categoryId: string) => void;
  suggestion: ReturnType<typeof shownSuggestion>;
  /** The name being typed (else the merchant or description), for the AI. */
  typedName: () => string;
  disabled: boolean;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('transaction.form');
  const [aiBusy, setAiBusy] = React.useState(false);
  const [aiNote, setAiNote] = React.useState<string | null>(null);

  /**
   * Asks the AI for the category from the name being typed (else, for a
   * movement made by hand, its merchant or description; else the bank
   * text, on the server) and the amount. The answer is picked, not saved.
   */
  async function askAi() {
    setAiBusy(true);
    setAiNote(null);
    try {
      const found = await suggestCategoryWithAi(
        transactionId,
        typedName() || null,
        gql,
      );
      const option = found.categoryId
        ? options.find((o) => o.value === found.categoryId)
        : undefined;
      if (option) {
        onChange(option.value);
        setAiNote(tf('aiPicked', { category: option.label }));
      } else {
        setAiNote(tf(found.aiUnavailable ? 'aiUnavailable' : 'aiNone'));
      }
    } catch (error) {
      setAiNote(transactionErrorMessage(error, t));
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Combobox
            label={tf('category')}
            options={options}
            value={value || undefined}
            onChange={(categoryId) => {
              onChange(categoryId ?? '');
              setAiNote(null);
            }}
            placeholder={tf('categoryPlaceholder')}
            searchPlaceholder={tf('categorySearch')}
            emptyText={tf('noResults')}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 rounded-input"
          aria-label={tf('aiSuggest')}
          title={tf('aiSuggestHint')}
          disabled={aiBusy || disabled}
          onClick={askAi}
        >
          {aiBusy ? (
            <Loader2 aria-hidden className="animate-spin" />
          ) : (
            <Sparkles aria-hidden />
          )}
        </Button>
      </div>
      {aiNote ? (
        <p role="status" className="px-1 text-xs text-on-surface-variant">
          {aiNote}
        </p>
      ) : null}
      {suggestion ? (
        <button
          type="button"
          onClick={() => onChange(suggestion.categoryId)}
          aria-label={tf('suggestedApply', {
            category: suggestion.label,
          })}
          className="inline-flex min-h-8 max-w-full items-center gap-1.5 self-start rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-medium text-brand-ink transition-colors hover:bg-brand/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <History aria-hidden className="size-3.5 shrink-0" />
          <span className="truncate">
            {tf('suggested', { category: suggestion.label })}
          </span>
          <span className="shrink-0 font-normal text-on-surface-variant">
            ·{' '}
            {suggestion.source === 'history'
              ? tf('suggestedBy.history', {
                  count: suggestion.count,
                })
              : tf(`suggestedBy.${suggestion.source}`)}
          </span>
        </button>
      ) : null}
    </div>
  );
}
