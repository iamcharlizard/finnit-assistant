'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Checkbox } from '@finnit/ui/components/ui/checkbox';
import { Progress } from '@finnit/ui/components/ui/progress';
import { cn } from '@finnit/ui/lib/utils';

import type {
  LenderItemResult,
  LenderItemView,
} from '@finnit/core/debts/lender-payment';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';

/**
 * One open item owed to the lender: a checkbox, its date (or "Sin fecha
 * límite"), concept, what is left and "Vencido"; a bar when it is paid in
 * part, and the bar it ends with after this payment (`result`).
 */
export function LenderItemRow({
  item,
  checked,
  onCheckedChange,
  result,
  receiver,
}: {
  item: LenderItemView;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** What this payment does to it; absent when it doesn't reach it. */
  result?: LenderItemResult;
  /** It receives what is left over. */
  receiver: boolean;
}) {
  const tp = useTranslations('debts.lenderPayment');
  const locale = useLocale();
  const id = `lender-item-${item.id}`;
  const money = (n: number) => formatMoney(n, DEFAULT_CURRENCY, locale);
  // After this payment, when it isn't settled: how much it ends up paid.
  const afterLabel =
    result && !result.settles
      ? tp('paidOf', {
          paid: money(result.paidAfter),
          amount: money(item.amount),
        })
      : null;
  const progress = result ? result.progressAfter : item.progress;
  const showBar = Boolean(result) || item.paidLabel !== null;

  return (
    <li>
      <label
        htmlFor={id}
        className={cn(
          'flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-accent',
          (checked || receiver) && 'bg-accent/60',
        )}
      >
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(value) => onCheckedChange(value === true)}
          className="mt-0.5"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{item.dateLabel}</span>
            {item.overdue ? (
              <Badge variant="expense">{tp('overdue')}</Badge>
            ) : null}
          </span>
          <span className="truncate text-xs text-on-surface-variant">
            {item.concept}
          </span>
          {showBar ? (
            <span className="flex flex-col gap-1">
              <Progress
                value={progress * 100}
                indicatorColor={result ? 'var(--income)' : undefined}
                aria-label={afterLabel ?? item.paidLabel ?? item.dueLabel}
              />
              {(afterLabel ?? item.paidLabel) ? (
                <span className="text-xs text-on-surface-variant tabular-nums">
                  {afterLabel ?? item.paidLabel}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
        <span className="shrink-0 text-right text-sm tabular-nums">
          {item.dueLabel}
        </span>
      </label>
    </li>
  );
}
