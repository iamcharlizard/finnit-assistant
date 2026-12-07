import { useTranslations } from 'next-intl';

import { TONE_TEXT } from '@finnit/ui/components/advisor/tone';
import { FinancialHealthChart } from '@finnit/ui/components/finance/financial-health-chart';
import { cn } from '@finnit/ui/lib/utils';

import type { HealthView } from '@finnit/core/advisor/view';
import type { HealthCardView } from '@finnit/core/health/view';

/** The thermometer and what makes it up (with each factor's lever full screen). */
export function HealthBlock({ view, full }: { view: HealthView; full: boolean }) {
  const { card } = view;
  return (
    <div className="@container">
      <div className="flex flex-col gap-3 @lg:flex-row @lg:items-start">
        <FinancialHealthChart
          percentage={card.percentage}
          label={view.title ?? card.label}
          rating={card.rating}
          caption={card.caption}
          className="@lg:w-64 @lg:shrink-0"
        />
        <HealthFactors card={card} detailed={full} className="min-w-0 flex-1" />
      </div>
    </div>
  );
}

/** Each factor with its figure and status; `detailed` adds score, weight and lever. */
export function HealthFactors({
  card,
  detailed = false,
  className,
}: {
  card: HealthCardView;
  detailed?: boolean;
  className?: string;
}) {
  const t = useTranslations('health');
  return (
    <section className={cn('flex flex-col gap-2', className)}>
      <h4 className="text-xs font-medium text-on-surface-variant">
        {t('factorsTitle')}
      </h4>
      <ul className="flex flex-col divide-y divide-outline/60">
        {card.factors.map((f) => (
          <li key={f.key} className="flex flex-col gap-0.5 py-1.5 text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-on-background">{f.name}</span>
              <span className="shrink-0 tabular-nums">
                <span className="text-on-background">{f.value}</span>
                <span className={cn('ml-2 text-xs font-medium', TONE_TEXT[f.tone])}>
                  {f.statusLabel}
                </span>
              </span>
            </div>
            {detailed ? (
              <span className="text-[11px] text-on-surface-variant tabular-nums">
                {t('score', { score: f.score })} · {f.weight}
                {f.hint ? ` · ${f.hint}` : ''}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {!detailed && card.topLever ? (
        <p className="text-[11px] leading-4 text-on-surface-variant">
          {card.topLever}
        </p>
      ) : null}
    </section>
  );
}
