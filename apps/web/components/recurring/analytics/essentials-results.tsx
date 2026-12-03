'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';

import {
  LEVEL_COLOR,
  type RecurringAnalytics,
} from '@finnit/core/recurring/analytics';

const LEVEL_BADGE = {
  essential: 'success',
  reducible: 'muted',
  dispensable: 'expense',
} as const;

/**
 * What the AI judged essential, reducible or dispensable: a bar by level,
 * each level's total, the possible savings and every payment with its level.
 */
export function EssentialsResults({
  essentials,
}: {
  essentials: RecurringAnalytics['essentials'];
}) {
  const t = useTranslations('recurring.analytics');
  return (
    <>
      <div
        aria-hidden
        className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full bg-track"
      >
        {essentials.levels
          .filter((level) => level.value > 0)
          .map((level) => (
            <span
              key={level.level}
              style={{
                flexGrow: level.value,
                background: LEVEL_COLOR[level.level],
              }}
            />
          ))}
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {essentials.levels.map((level) => (
          <div key={level.level} className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-xs text-on-surface-variant">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: LEVEL_COLOR[level.level] }}
              />
              {level.label}
            </dt>
            <dd className="text-lg font-bold text-on-background tabular-nums">
              {level.amount}
            </dd>
            <dd className="text-xs text-on-surface-variant">
              {t('count', { count: level.count })} · {level.percent}%
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm font-medium text-on-background">
        {essentials.savingsValue > 0
          ? t('savings', { amount: essentials.savings })
          : t('noSavings')}
      </p>
    </>
  );
}

/** The payments the AI classified, each with its level and the reason. */
export function EssentialsList({
  items,
}: {
  items: RecurringAnalytics['essentials']['items'];
}) {
  const t = useTranslations('recurring.analytics');
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-bold text-on-background">{t('listTitle')}</h3>
      <ul className="flex flex-col divide-y divide-outline">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2.5">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm text-on-background">
                {item.name}
              </span>
              {item.reason ? (
                <span className="text-xs text-on-surface-variant">
                  {item.reason}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-sm font-medium text-on-background tabular-nums">
                {item.amount}
              </span>
              <Badge variant={LEVEL_BADGE[item.level]}>{item.levelLabel}</Badge>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
