import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';

import type { TransactionLoanPaymentsView } from '@finnit/core/transaction-detail/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { appHref } from '@/lib/nav/app-href';

/**
 * "Pago a Oscar": every loan this movement pays, with what it put on each
 * one and on each installment or scheduled payment ("Lavadora 02/06 ·
 * $458.33"). Tapping a loan or a row closes the sheet and opens the loan.
 */
export function LoanPaymentsSection({ view }: { view: TransactionLoanPaymentsView }) {
  const router = useRouter();
  const open = (href: string) => {
    router.back();
    router.push(appHref(href));
  };
  return (
    <TwView className="gap-3 rounded-[20px] border border-outline bg-surface p-5">
      <Text weight="medium" className="text-[11px] uppercase tracking-[0.15em] text-on-surface-variant">
        {view.title}
      </Text>
      {view.loans.map((loan, index) => (
        <TwView key={loan.debtId} className={cn('gap-1', index > 0 && 'border-t border-glass-border pt-3')}>
          <TwPressable
            accessibilityRole="link"
            onPress={() => open(loan.href)}
            className="flex-row items-center gap-2 rounded-input py-1 active:bg-track"
          >
            <Text weight="medium" numberOfLines={1} className="min-w-0 flex-1 text-sm text-brand-ink">
              {loan.name}
            </Text>
            {loan.amountLabel ? (
              <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
                {loan.amountLabel}
              </Text>
            ) : null}
            <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
          </TwPressable>
          {loan.rows.map((row) => (
            <TwPressable
              key={row.id}
              accessibilityRole="link"
              accessibilityLabel={row.label}
              onPress={() => open(row.href)}
              className="flex-row items-center gap-3 rounded-input py-1.5 pl-3 active:bg-track"
            >
              <TwView className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm">
                  {row.concept}
                </Text>
                {row.dateLabel ? <Text className="text-xs text-on-surface-variant">{row.dateLabel}</Text> : null}
              </TwView>
              <Text className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
                {row.amountLabel}
              </Text>
            </TwPressable>
          ))}
        </TwView>
      ))}
    </TwView>
  );
}
