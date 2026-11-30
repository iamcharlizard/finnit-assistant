import * as React from 'react';
import { useTranslations } from 'use-intl';
import { ChevronRight } from 'lucide-react-native';

import { debtErrorMessage, settleChargeInstallments, type ChargeSettleMode } from '@finnit/core/debts/api';
import type { ChargeInstallmentRow, ChargeInstallmentStatus, ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge, type BadgeVariant } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

export const INSTALLMENT_STATUS_VARIANT: Record<ChargeInstallmentStatus, BadgeVariant> = {
  paid: 'income',
  historical: 'muted',
  upcoming: 'outline',
  overdue: 'expense',
};

/**
 * A purchase's payments (the web's ChargePaymentsDialog): each on its due
 * date with its status; an open one opens to change its date or amount.
 * When they don't add up to the purchase's total, an alert offers to make
 * the total their sum or spread the difference over the open ones.
 */
export function ChargePaymentsSheet({
  view,
  loanName,
  onEdit,
  onSettled,
  onClose,
}: {
  view: ChargeScheduleView;
  loanName: string;
  onEdit: (row: ChargeInstallmentRow & { id: string }) => void;
  onSettled: (message: string) => void;
  onClose: () => void;
}) {
  const tc = useTranslations('debts.chargeSchedule');
  const { t } = useLocalizer();
  const gql = useGql();
  const [busy, setBusy] = React.useState<ChargeSettleMode | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const notStored = view.rows.some((row) => row.id === null);

  async function settle(mode: ChargeSettleMode) {
    setBusy(mode);
    setError(null);
    try {
      await settleChargeInstallments(view.chargeId, mode, gql);
      onSettled(tc(mode === 'total' ? 'settledTotal' : 'settledSpread'));
    } catch (cause) {
      setError(debtErrorMessage(cause, t));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && busy === null && onClose()}
      title={tc('title', { name: view.title })}
      description={tc('description', { loan: loanName })}
      closeLabel={t('common.close')}
    >
      <SheetBody contentClassName="gap-3">
        {view.mismatch ? (
          <TwView accessibilityRole="alert" className="gap-3 rounded-input border border-expense-30 bg-expense-10 p-3">
            <Text className="text-sm">
              {tc(view.mismatch.difference > 0 ? 'mismatchMore' : 'mismatchLess', { amount: view.mismatch.differenceLabel })}
            </Text>
            <TwView className="flex-row flex-wrap gap-2">
              <Button size="sm" label={tc('updateTotal')} disabled={busy !== null} onPress={() => void settle('total')} />
              {view.canSpread ? (
                <Button size="sm" variant="outline" label={tc('spread')} disabled={busy !== null} onPress={() => void settle('spread')} />
              ) : null}
            </TwView>
          </TwView>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {error}
          </Text>
        ) : null}
        <TwView className="flex-row gap-3">
          <TwView className="flex-1">
            <Text className="text-xs text-on-surface-variant">{tc('total')}</Text>
            <Text weight="bold" className="text-sm">
              {view.totalLabel}
            </Text>
          </TwView>
          <TwView className="flex-1">
            <Text className="text-xs text-on-surface-variant">{tc('sum')}</Text>
            <Text weight="bold" className={cn('text-sm', view.mismatch && 'text-expense')}>
              {view.sumLabel}
            </Text>
          </TwView>
          <TwView className="flex-1 items-end">
            <Text className="text-xs text-on-surface-variant">{view.progressLabel}</Text>
          </TwView>
        </TwView>
        {view.rows.length === 0 ? <Text className="text-sm text-on-surface-variant">{tc('empty')}</Text> : null}
        {notStored ? <Text className="text-xs text-on-surface-variant">{tc('notStored')}</Text> : null}
        <TwView>
          {view.rows.map((row, index) => {
            const editable = row.editable && row.id !== null;
            const content = (
              <>
                <Text className="w-10 text-xs text-on-surface-variant">
                  {row.number}/{row.of}
                </Text>
                <TwView className="min-w-0 flex-1 gap-0.5">
                  <Text className="text-sm">{row.dateLabel}</Text>
                  <TwView className="flex-row flex-wrap gap-1">
                    <Badge variant={INSTALLMENT_STATUS_VARIANT[row.status]} label={tc(`status.${row.status}`)} />
                    {row.edited ? <Badge variant="muted" label={tc('edited')} /> : null}
                  </TwView>
                </TwView>
                <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
                  {row.amountLabel}
                </Text>
                {editable ? <Icon icon={ChevronRight} size={18} color="--on-surface-variant" /> : <TwView className="w-[18px]" />}
              </>
            );
            const rowClass = cn('flex-row items-center gap-3 py-2.5', index > 0 && 'border-t border-glass-border');
            return editable ? (
              <TwPressable
                key={row.number}
                accessibilityRole="button"
                accessibilityLabel={`${tc('edit.action')} ${row.number}`}
                onPress={() => onEdit({ ...row, id: row.id! })}
                className={cn(rowClass, 'active:opacity-70')}
              >
                {content}
              </TwPressable>
            ) : (
              <TwView key={row.number} className={rowClass}>
                {content}
              </TwView>
            );
          })}
        </TwView>
      </SheetBody>
    </Sheet>
  );
}
