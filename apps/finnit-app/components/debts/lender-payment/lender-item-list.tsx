import type { LenderItemResult, LenderPaymentView } from '@finnit/core/debts/lender-payment';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { LenderItemRow } from './lender-item-row';

/**
 * Every open item owed to the lender, grouped by loan (the loan's name and
 * balance when there are several), each with its tick and what the money
 * does to it. Shared by "Pagar a Oscar" and "Reabrir pago".
 */
export function LenderItemList({
  view,
  picked,
  results,
  onToggle,
}: {
  view: LenderPaymentView;
  picked: readonly string[];
  results: Record<string, LenderItemResult> | undefined;
  onToggle: (id: string, on: boolean) => void;
}) {
  return view.loans
    .filter((loan) => loan.items.length > 0)
    .map((loan) => (
      <TwView key={loan.debtId} className="gap-1">
        {view.loans.length > 1 ? (
          <TwView className="flex-row items-center justify-between gap-2 px-1">
            <Text weight="bold" numberOfLines={1} className="min-w-0 flex-1 text-xs uppercase tracking-wide text-on-surface-variant">
              {loan.name}
            </Text>
            <Text className="text-xs text-on-surface-variant" style={{ fontVariant: ['tabular-nums'] }}>
              {loan.balanceLabel}
            </Text>
          </TwView>
        ) : null}
        <TwView className="rounded-input border border-input">
          {loan.items.map((item, index) => (
            <LenderItemRow
              key={item.id}
              item={item}
              first={index === 0}
              checked={picked.includes(item.id)}
              result={results?.[item.id]}
              onToggle={(on) => onToggle(item.id, on)}
            />
          ))}
        </TwView>
      </TwView>
    ));
}
