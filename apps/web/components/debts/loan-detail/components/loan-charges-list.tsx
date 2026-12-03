'use client';

import { useTranslations } from 'next-intl';
import { Trash2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import type { ChargeRow } from '@finnit/core/debts/detail-view';
import { useLocalizer } from '@/lib/i18n/client';

/** The amounts added to the loan later, each with its terms and a delete. */
export function LoanChargesList({
  charges,
  busy,
  onDelete,
}: {
  charges: ChargeRow[];
  busy: string | null;
  onDelete: (id: string) => void;
}) {
  const { t } = useLocalizer();
  const td = useTranslations('debts.detail');
  return (
    <section aria-labelledby="loan-charges" className="flex flex-col gap-3">
      <h2
        id="loan-charges"
        className="px-1 text-lg font-bold text-on-background"
      >
        {td('chargesTitle')}
      </h2>
      <ul className="divide-y divide-outline rounded-card border border-outline bg-surface">
        {charges.map((charge) => (
          <li
            key={charge.id}
            className="flex flex-wrap items-center gap-3 px-4 py-3"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-on-background">
                {charge.description ?? td('chargeUntitled')}
              </span>
              <span className="text-xs text-on-surface-variant">
                {[
                  charge.dateLabel,
                  t(`debts.destinations.${charge.destination}`),
                  charge.purpose,
                  charge.installments
                    ? td('chargeInstallments', { count: charge.installments })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="text-right text-sm tabular-nums">
              <span className="block font-medium text-on-background">
                {charge.total}
              </span>
              {charge.total !== charge.principal ? (
                <span className="block text-xs text-on-surface-variant">
                  {td('chargePrincipal', { amount: charge.principal })}
                </span>
              ) : null}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={busy === charge.id}
              aria-label={td('deleteCharge')}
              onClick={() => onDelete(charge.id)}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
