'use client';

import { useTranslations } from 'next-intl';

import { DonutRing } from '@finnit/ui/components/finance/donut-ring';
import { LegendRow } from '@finnit/ui/components/finance/legend-row';
import { StatFigure } from '@finnit/ui/components/finance/stat-figure';
import { InfoHint } from '@finnit/ui/components/ui/info-hint';

import type {
  LoanOutstanding,
  LoanPaidShare,
} from '@finnit/core/debts/detail-view';
import { OutstandingBar } from './outstanding-bar';

const PAID = 'var(--income)';
const PENDING = 'var(--track)';

/**
 * The loan at a glance: a donut of paid vs everything owed, and what is
 * left: the principal (about what paying it off today takes) and the
 * balance with interest, VAT and fees, split in a stacked bar.
 */
export function LoanProgress({
  share,
  outstanding,
  historicalPaid,
  next,
  lender,
}: {
  share: LoanPaidShare;
  outstanding: LoanOutstanding;
  /** Paid before registering it, or null. */
  historicalPaid: string | null;
  /** "Próximo pago: …", or null. */
  next: string | null;
  lender: string | null;
}) {
  const t = useTranslations('debts.detail.summary');

  return (
    <div className="grid gap-3 @2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section
        aria-labelledby="loan-paid-share"
        className="flex flex-col gap-4 rounded-card border border-outline bg-surface p-4"
      >
        <h2
          id="loan-paid-share"
          className="text-sm font-bold text-on-background"
        >
          {t('paidTitle')}
        </h2>
        <div className="flex flex-wrap items-center gap-5">
          <div
            role="img"
            aria-label={t('paidAria', {
              percent: share.percent,
              paid: share.paidLabel,
              total: share.totalLabel,
            })}
            className="relative size-[140px] shrink-0"
          >
            <DonutRing
              percentage={share.percent}
              fillColor={PAID}
              trackColor={PENDING}
              strokeWidth={14}
            />
            <span className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-on-background tabular-nums">
                {share.percent}%
              </span>
              <span className="text-xs text-on-surface-variant">
                {t('paidCenter')}
              </span>
            </span>
          </div>
          <dl className="flex min-w-40 flex-1 flex-col gap-2 text-sm">
            <LegendRow
              color={PAID}
              label={t('paid')}
              value={share.paidLabel}
              hint={
                historicalPaid ? (
                  <InfoHint label={t('paidInfo')}>
                    {t('historical', { amount: historicalPaid })}
                  </InfoHint>
                ) : null
              }
            />
            <LegendRow
              color={PENDING}
              label={t('pending')}
              value={share.pendingLabel}
            />
            <div className="flex items-baseline justify-between gap-3 border-t border-outline pt-2">
              <dt className="text-on-surface-variant">{t('total')}</dt>
              <dd className="font-bold text-on-background tabular-nums">
                {share.totalLabel}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section
        aria-labelledby="loan-outstanding"
        className="flex flex-col gap-4 rounded-card border border-outline bg-surface p-4"
      >
        <h2
          id="loan-outstanding"
          className="text-sm font-bold text-on-background"
        >
          {t('outstandingTitle')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatFigure
            label={t('payoff')}
            value={outstanding.payoffLabel}
            hint={
              <InfoHint label={t('payoffInfo')}>
                <span className="flex flex-col gap-2">
                  <span>
                    {outstanding.estimated
                      ? t('payoffEstimated')
                      : t('payoffHint')}
                  </span>
                  {outstanding.savingLabel ? (
                    <span>
                      {t('saving', {
                        amount: outstanding.savingLabel,
                        lender: lender ?? t('lenderFallback'),
                      })}
                    </span>
                  ) : null}
                </span>
              </InfoHint>
            }
          />
          <StatFigure
            label={t('withInterest')}
            value={outstanding.totalLabel}
            hint={
              <InfoHint label={t('withInterestInfo')}>
                {t('withInterestHint')}
              </InfoHint>
            }
          />
        </div>
        {outstanding.parts.length > 0 ? (
          <OutstandingBar outstanding={outstanding} />
        ) : null}
        {next ? (
          <p className="text-xs font-medium text-on-background">{next}</p>
        ) : null}
      </section>
    </div>
  );
}
