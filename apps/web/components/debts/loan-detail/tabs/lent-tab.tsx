'use client';

import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { InfoHint } from '@finnit/ui/components/ui/info-hint';

import { PurchaseCards } from '@/components/debts/purchase-cards';
import type { ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import type { LentRow } from '@finnit/core/debts/detail-view';

/**
 * Each amount lent (personal loans) or purchase financed (purchase
 * financing), with a way to add another.
 */
export function LentTab({
  rows,
  schedules,
  personal,
  busy,
  onAdd,
  onPayments,
  onEdit,
  onDelete,
}: {
  rows: LentRow[];
  schedules: Map<string, ChargeScheduleView>;
  personal: boolean;
  busy: string | null;
  onAdd: () => void;
  onPayments: (chargeId: string) => void;
  onEdit: (chargeId: string) => void;
  onDelete: (chargeId: string) => void;
}) {
  const td = useTranslations('debts.detail');
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-1 px-1 text-lg font-bold text-on-background">
          {td(personal ? 'lent.titlePersonal' : 'lent.titlePurchase')}
          {personal ? (
            <InfoHint label={td('lent.titlePersonal')}>
              {td('lent.hintPersonal')}
            </InfoHint>
          ) : null}
        </h2>
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus aria-hidden />{' '}
          {td(personal ? 'lent.addPersonal' : 'lent.addPurchase')}
        </Button>
      </div>
      <PurchaseCards
        rows={rows}
        schedules={schedules}
        personal={personal}
        busy={busy}
        onPayments={onPayments}
        onEdit={onEdit}
        onDelete={onDelete}
      />
    </>
  );
}
