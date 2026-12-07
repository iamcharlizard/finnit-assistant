'use client';

import { useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';

import { useLocalizer } from '@/lib/i18n/client';
import {
  suggestionsView,
  type AdvisorSuggestionView,
} from '@finnit/core/advisor/suggestions';

/**
 * The empty chat: what the advisor is for and starter questions. Most
 * send at once; "prefill" ones put their text in the composer (they need
 * an amount).
 */
export function SuggestedPrompts({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (suggestion: AdvisorSuggestionView) => void;
}) {
  const t = useTranslations('advisor');
  const localizer = useLocalizer();
  const suggestions = suggestionsView(localizer);
  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-income/10 text-income">
        <Sparkles aria-hidden className="size-6" />
      </span>
      <div className="flex max-w-md flex-col gap-1.5">
        <h2 className="text-lg font-bold text-on-background">
          {t('emptyTitle')}
        </h2>
        <p className="text-sm text-on-surface-variant">{t('emptyBody')}</p>
      </div>
      <ul className="flex max-w-xl flex-wrap justify-center gap-2">
        {suggestions.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(s)}
              className="min-h-9 rounded-chip border border-outline bg-surface px-3.5 py-1.5 text-sm text-on-background transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
            >
              {s.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
