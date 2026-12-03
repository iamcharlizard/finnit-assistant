'use client';

import type { LoanDetailData } from '@/lib/debts/load';
import { LoanChargesList } from '../components/loan-charges-list';
import { LoanDetails } from '../components/loan-details';

/**
 * "Detalles": what defines the loan (editable) and, for loans that don't
 * list each amount in a tab of their own, the amounts added later.
 */
export function DetailsTab({
  data,
  showCharges,
  busy,
  onSaved,
  onDeleteCharge,
}: {
  data: LoanDetailData;
  showCharges: boolean;
  busy: string | null;
  onSaved: () => void;
  onDeleteCharge: (id: string) => void;
}) {
  const { view, categories, today } = data;
  return (
    <>
      {view.debt.kind === 'loan' ? (
        <LoanDetails
          debt={view.debt}
          facts={view.facts}
          categories={categories}
          today={today}
          onSaved={onSaved}
        />
      ) : null}
      {showCharges && view.charges.length > 0 ? (
        <LoanChargesList
          charges={view.charges}
          busy={busy}
          onDelete={onDeleteCharge}
        />
      ) : null}
    </>
  );
}
