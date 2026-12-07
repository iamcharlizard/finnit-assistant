'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';

import { TONE_TEXT } from '@finnit/ui/components/advisor/tone';
import { FinancialHealthChart } from '@finnit/ui/components/finance/financial-health-chart';
import { InfoHint } from '@finnit/ui/components/ui/info-hint';
import { cn } from '@finnit/ui/lib/utils';

import { useFeature } from '@/components/features/features-provider';
import { useAdvisorFormat } from '@/components/advisor/use-advisor-format';
import {
  buildHealthCard,
  type ApiFinancialHealth,
} from '@finnit/core/health/view';

/**
 * The financial health thermometer on Inicio: score, level and a caption,
 * what makes it up in an InfoHint, the factor that would add the most
 * points, and (with the advisor on) a link to ask about it.
 */
export function DashboardHealth({ health }: { health: ApiFinancialHealth }) {
  const t = useTranslations('health');
  const format = useAdvisorFormat();
  const advisor = useFeature('advisor');
  const card = React.useMemo(
    () => buildHealthCard(health, format),
    [health, format],
  );

  return (
    <section className="relative flex flex-col gap-3">
      <FinancialHealthChart
        percentage={card.percentage}
        label={card.label}
        rating={card.rating}
        caption={card.caption}
        className="w-full"
      />
      <div className="absolute top-4 right-4">
        <InfoHint label={t('factorsTitle')} side="bottom">
          <div className="flex w-64 flex-col gap-2">
            <p className="text-xs font-bold">{t('factorsTitle')}</p>
            <ul className="flex flex-col gap-1.5">
              {card.factors.map((f) => (
                <li
                  key={f.key}
                  className="flex items-baseline justify-between gap-3 text-xs"
                >
                  <span>{f.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {f.value}
                    <span
                      className={cn('ml-1.5 font-medium', TONE_TEXT[f.tone])}
                    >
                      {f.statusLabel}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] opacity-80">{t('computedAt')}</p>
          </div>
        </InfoHint>
      </div>
      {card.topLever || advisor ? (
        <div className="flex flex-col gap-2 px-1">
          {card.topLever ? (
            <p className="text-xs text-on-surface-variant">{card.topLever}</p>
          ) : null}
          {advisor ? (
            <Link
              href="/advisor"
              className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-income hover:underline"
            >
              <Sparkles aria-hidden className="size-4" />
              {t('openAdvisor')}
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
