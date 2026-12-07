'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';

import type { CardPeriodView } from '@finnit/core/accounts/card-period';

/**
 * "Pagos a meses", the fixed part (in the toolbar): what the installments
 * of purchases in installments this cut-off bills add up to.
 */
export function InstallmentsHead({ period }: { period: CardPeriodView }) {
  const t = useTranslations();
  if ((period.split?.plans ?? []).length === 0) {
    return (
      <p className="px-1 text-sm text-on-surface-variant">
        {t('accounts.cardPeriodMovements.installmentsEmpty')}
      </p>
    );
  }
  return (
    <div className="flex items-baseline justify-between gap-3 px-1">
      <p className="text-xs text-on-surface-variant">
        {t('accounts.cardPeriodMovements.installmentsHint')}
      </p>
      {period.split ? (
        <p className="text-sm font-bold tabular-nums text-on-background">
          <span className="sr-only">
            {t('cards.period.installmentsInCycle')}:{' '}
          </span>
          {period.split.installments}
        </p>
      ) : null}
    </div>
  );
}

/** "Pagos a meses", the list that scrolls: those installments; each opens its purchase. */
export function InstallmentsTab({ period }: { period: CardPeriodView }) {
  const plans = period.split?.plans ?? [];
  if (plans.length === 0) return null;
  return (
    <ul className="grid gap-2 @3xl:grid-cols-2">
      {plans.map((plan) => (
        <li key={`${plan.debtId}:${plan.label}`}>
          <Link
            href={plan.href}
            className="flex items-center gap-3 rounded-2xl border border-glass-border bg-surface/60 p-3.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm font-medium text-on-background">
                {plan.label}
              </span>
              {plan.left ? (
                <span className="text-xs text-on-surface-variant">
                  {plan.left}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-on-background">
              {plan.amount}
            </span>
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 text-on-surface-variant"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
