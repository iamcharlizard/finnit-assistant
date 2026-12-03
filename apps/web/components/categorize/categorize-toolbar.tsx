'use client';

import { Sparkles } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import { useLocalizer } from '@/lib/i18n/client';
import { SelectAllToggle } from './select-all-toggle';

/**
 * Above "Por clasificar"'s list: select all, how many are shown, "Sugerir
 * con IA", and accepting or rejecting every suggestion in view.
 */
export function CategorizeToolbar({
  allSelected,
  onToggleAll,
  shown,
  total,
  busy,
  canSuggest,
  suggesting,
  onSuggest,
  reviewCount,
  onReviewAll,
}: {
  allSelected: boolean;
  onToggleAll: () => void;
  shown: number;
  total: number;
  /** Something is running: the buttons wait. */
  busy: boolean;
  canSuggest: boolean;
  suggesting: boolean;
  onSuggest: () => void;
  /** Suggestions waiting for an answer (0 hides "Aceptar/Rechazar todas"). */
  reviewCount: number;
  onReviewAll: (action: 'accept' | 'reject') => void;
}) {
  const { t } = useLocalizer();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SelectAllToggle checked={allSelected} onToggle={onToggleAll} />
        <p
          className="mr-auto px-1 text-xs text-on-surface-variant"
          aria-live="polite"
        >
          {t('categorize.count', { shown: String(shown), total })}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy || !canSuggest}
          onClick={onSuggest}
          title={t('categorize.suggestHint')}
        >
          <Sparkles aria-hidden />
          {suggesting ? t('categorize.suggesting') : t('categorize.suggest')}
        </Button>
      </div>

      {reviewCount > 0 ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onReviewAll('accept')}
          >
            {t('categorize.acceptAll', { count: reviewCount })}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onReviewAll('reject')}
          >
            {t('categorize.rejectAll', { count: reviewCount })}
          </Button>
        </div>
      ) : null}
    </>
  );
}
