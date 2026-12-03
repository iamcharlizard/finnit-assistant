'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';
import { cn } from '@finnit/ui/lib/utils';

import type { CategoryRow } from '@finnit/core/categories/view';
import { ICON_COLORS } from '@finnit/core/finance/categories';
import { CATEGORY_ICONS } from '@/lib/finance/category-icons';

/** A category's icon, name, badges and this month's use; `main` is larger. */
export function CategoryRowLabel({
  row,
  main,
}: {
  row: CategoryRow;
  main: boolean;
}) {
  const t = useTranslations('categories');
  const Icon = CATEGORY_ICONS[row.iconKey];
  return (
    <span
      className={cn(
        'flex min-w-0 flex-1 items-center gap-3',
        row.hidden && 'opacity-50',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex shrink-0 items-center justify-center rounded-full text-white',
          main ? 'size-10' : 'size-8',
        )}
        style={{ backgroundColor: ICON_COLORS[row.iconKey] }}
      >
        <Icon className={main ? 'size-5' : 'size-4'} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'truncate text-on-background',
              main ? 'font-semibold' : 'text-sm',
            )}
          >
            {row.name}
          </span>
          {row.isDefault ? null : <Badge variant="highlight">{t('own')}</Badge>}
          {row.excludeFromTotals ? (
            <Badge variant="muted">{t('untracked')}</Badge>
          ) : null}
        </span>
        <span className="text-xs text-on-surface-variant">
          {row.hidden ? t('hiddenHint') : t('thisMonth', { count: row.count })}
        </span>
      </span>
    </span>
  );
}
