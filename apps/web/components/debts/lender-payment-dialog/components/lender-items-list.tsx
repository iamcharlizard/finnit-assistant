'use client';

import type {
  LenderItemResult,
  LenderPaymentView,
} from '@finnit/core/debts/lender-payment';

import { LenderItemRow } from './lender-item-row';

/**
 * The open items of every loan owed to the lender, grouped by loan, each
 * with its checkbox and resulting bar: "¿Qué pagos cubre?" when paying,
 * "¿A qué pago lo pasamos?" when reopening one.
 */
export function LenderItemsList({
  view,
  picked,
  results,
  receiverId,
  onToggle,
  title,
  hint,
}: {
  view: LenderPaymentView | null;
  picked: ReadonlyArray<string>;
  results: Record<string, LenderItemResult> | undefined;
  receiverId: string | null;
  onToggle: (id: string, on: boolean) => void;
  title: string;
  hint: string;
}) {
  if (!view) return null;
  const loans = view.loans.filter((loan) => loan.items.length > 0);
  if (loans.length === 0) return null;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      <p className="px-1 text-xs text-on-surface-variant">{hint}</p>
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
                  onCheckedChange={(on) => onToggle(item.id, on)}
                  result={results?.[item.id]}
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
