'use client';

import { useTranslations } from 'next-intl';
import { CircleCheck, CircleX } from 'lucide-react';

import type { TestPushOutcome } from '@finnit/core/developers/view';

/** What happened to each device in the last test push. */
export function TestResults({ outcome }: { outcome: TestPushOutcome }) {
  const t = useTranslations('developers.test');
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2 rounded-xl border border-outline bg-surface p-3"
    >
      <h3 className="text-sm font-semibold text-on-background">{t('results')}</h3>
      <p className="text-sm text-on-surface-variant">{outcome.message}</p>
      {outcome.lines.length ? (
        <ul className="flex flex-col gap-1">
          {outcome.lines.map((line) => (
            <li key={line.deviceId} className="flex items-start gap-2 text-sm">
              {line.ok ? (
                <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-income" />
              ) : (
                <CircleX aria-hidden className="mt-0.5 size-4 shrink-0 text-expense" />
              )}
              <span className="min-w-0 text-on-background">
                <span className="font-medium">{line.title}</span>
                <span className="text-on-surface-variant"> · {line.text}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
