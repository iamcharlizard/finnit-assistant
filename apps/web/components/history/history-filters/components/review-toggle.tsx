'use client';

import { useTranslations } from 'next-intl';
import { Tags } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

/** "Por clasificar": the list shows the movements without a category. */
export function ReviewToggle({
  active,
  count,
  onToggle,
}: {
  active: boolean;
  /** How many "Por clasificar" has with the other filters. */
  count: number;
  onToggle: () => void;
}) {
  const t = useTranslations('history');
  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        'min-h-12 shrink-0',
        active &&
          'border-brand/40 bg-brand/10 text-brand-ink hover:bg-brand/15',
      )}
      aria-label={t('review.label', { count })}
    >
      <Tags aria-hidden />
      <span className="hidden sm:inline">{t('review.chip')}</span>
      <span
        className={cn(
          'rounded-full px-1.5 text-xs font-semibold tabular-nums',
          count > 0
            ? 'bg-brand text-brand-foreground'
            : 'bg-muted text-on-surface-variant',
        )}
      >
        {count > 999 ? '999+' : count}
      </span>
    </Button>
  );
}
