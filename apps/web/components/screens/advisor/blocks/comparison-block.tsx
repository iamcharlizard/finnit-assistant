import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { TONE_SOFT, TONE_TEXT } from '@finnit/ui/components/advisor/tone';
import { cn } from '@finnit/ui/lib/utils';

import type { ComparisonView } from '@finnit/core/advisor/view';

/** Before / after a decision, with the change colored by which way is better. */
export function ComparisonBlock({ view }: { view: ComparisonView }) {
  const t = useTranslations('advisor.blocks.columns');
  return (
    <div className="flex flex-col gap-2">
      {view.verdict ? (
        <span
          className={cn(
            'w-fit rounded-full px-3 py-1 text-xs font-bold',
            TONE_SOFT[view.verdict.tone],
          )}
        >
          {view.verdict.label}
        </span>
      ) : null}
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full text-[13px] tabular-nums">
          <thead>
            <tr className="border-b border-outline text-[11px] text-on-surface-variant">
              <th scope="col" className="py-1.5 pr-2 text-left font-medium">
                <span className="sr-only">{t('name')}</span>
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">
                {view.beforeLabel}
              </th>
              <th scope="col" className="px-2 py-1.5 text-right font-medium">
                {view.afterLabel}
              </th>
              <th scope="col" className="py-1.5 pl-2 text-right font-medium">
                {t('change')}
              </th>
            </tr>
          </thead>
          <tbody>
            {view.rows.map((row) => (
              <tr key={row.key} className="border-b border-outline/60 last:border-0">
                <th scope="row" className="py-1.5 pr-2 text-left font-normal text-on-background">
                  {row.label}
                </th>
                <td className="px-2 py-1.5 text-right whitespace-nowrap text-on-surface-variant">
                  {row.before}
                </td>
                <td className="px-2 py-1.5 text-right font-medium whitespace-nowrap text-on-background">
                  {row.after}
                </td>
                <td
                  className={cn(
                    'py-1.5 pl-2 text-right whitespace-nowrap',
                    TONE_TEXT[row.tone],
                  )}
                >
                  {row.change ? (
                    <span className="inline-flex items-center gap-0.5">
                      {row.direction === 'up' ? (
                        <ArrowUp aria-hidden className="size-3" />
                      ) : row.direction === 'down' ? (
                        <ArrowDown aria-hidden className="size-3" />
                      ) : null}
                      {row.change}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
