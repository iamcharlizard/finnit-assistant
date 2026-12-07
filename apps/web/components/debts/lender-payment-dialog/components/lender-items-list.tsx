'use client';

import { useTranslations } from 'next-intl';

import type { LenderPaymentState } from '../use-lender-payment';
import { LenderItemRow } from './lender-item-row';

/**
 * "¿Qué pagos cubre?": the open items of every loan owed to the lender,
 * grouped by loan, each with its checkbox and resulting bar.
 */
export function LenderItemsList({ state }: { state: LenderPaymentState }) {
  const tp = useTranslations('debts.lenderPayment');
  const { view, picked, preview, receiverId } = state;
  if (!view) return null;
  const loans = view.loans.filter((loan) => loan.items.length > 0);
  if (loans.length === 0) return null;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="px-1 text-sm font-medium">{tp('itemsTitle')}</legend>
      <p className="px-1 text-xs text-on-surface-variant">{tp('itemsHint')}</p>
      <div className="flex max-h-72 flex-col gap-3 overflow-y-auto rounded-input border border-input p-1">
        {loans.map((loan) => (
          <section key={loan.debtId} className="flex flex-col gap-1">
            {view.loans.length > 1 ? (
              <h4 className="flex items-baseline justify-between gap-2 px-2 pt-1 text-xs font-bold text-on-background">
                <span className="truncate">{loan.name}</span>
                <span className="shrink-0 font-normal text-on-surface-variant tabular-nums">
                  {loan.balanceLabel}
                </span>
              </h4>
            ) : null}
            <ul className="flex flex-col gap-1">
              {loan.items.map((item) => (
                <LenderItemRow
                  key={item.id}
                  item={item}
                  checked={picked.includes(item.id)}
                  onCheckedChange={(on) => state.toggle(item.id, on)}
                  result={preview?.results[item.id]}
                  receiver={receiverId === item.id}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </fieldset>
  );
}
