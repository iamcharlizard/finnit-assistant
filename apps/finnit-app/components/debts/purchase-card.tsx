import { useTranslations } from 'use-intl';

import type { ChargeScheduleView } from '@finnit/core/debts/charge-schedule-view';
import type { LentRow } from '@finnit/core/debts/detail-view';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';

/**
 * One purchase (or amount) of a loan, as a card like the debts': what it
 * cost and what is repaid, its payments paid, a warning when they don't
 * add up to its total, and a "⋮" (see its payments, edit, delete). A tap
 * opens its payments.
 */
export function PurchaseCard({
  row,
  schedule,
  personal,
  onPayments,
  onEdit,
  onDelete,
}: {
  row: LentRow;
  /** Its payments, when paid in installments. */
  schedule: ChargeScheduleView | null;
  personal: boolean;
  onPayments?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations('debts.detail');
  const tc = useTranslations('debts.chargeSchedule');
  const scheduled = schedule !== null && schedule.rows.length > 0;
  // A bar when it has payments, is partly paid (even one payment with no
  // schedule) or is paid off; the amount repaid sets it.
  const progressLabel = scheduled ? schedule.progressLabel : row.remainingLabel;
  const showProgress = scheduled || row.remainingLabel !== null || row.paidOff;
  const actions: MenuAction[] = [
    ...(onPayments ? [{ key: 'payments', label: tc('actions.viewPayments'), icon: 'list.bullet' as const, onPress: onPayments }] : []),
    ...(onEdit ? [{ key: 'edit', label: tc('actions.edit'), icon: 'pencil' as const, onPress: onEdit }] : []),
    ...(onDelete ? [{ key: 'delete', label: tc('actions.delete'), icon: 'trash' as const, onPress: onDelete, destructive: true }] : []),
  ];
  const facts = [row.dateLabel, row.method, row.installments ? t('lent.installments', { count: row.installments }) : null].filter(Boolean).join(' · ');
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={row.description}
      disabled={!onPayments}
      onPress={onPayments}
      className="gap-3 rounded-card border border-outline bg-surface p-4 active:bg-accent"
      style={row.paidOff ? { opacity: 0.7 } : undefined}
    >
      <TwView className="flex-row items-start gap-2">
        <TwView className="min-w-0 flex-1 gap-0.5">
          <Text weight="bold" numberOfLines={2} className="text-base">
            {row.description}
          </Text>
          <Text className="text-xs text-on-surface-variant">{facts}</Text>
          {row.paidOff ? (
            <TwView className="mt-1 flex-row">
              <Badge variant="income" label={t('lent.paid')} />
            </TwView>
          ) : null}
          {schedule?.mismatch ? (
            <TwView className="mt-1 flex-row">
              <Badge variant="expense" label={tc(schedule.mismatch.difference > 0 ? 'mismatchMore' : 'mismatchLess', { amount: schedule.mismatch.differenceLabel })} />
            </TwView>
          ) : null}
        </TwView>
        <ActionsMenu label={tc('actions.more', { name: row.description })} actions={actions} />
      </TwView>
      <TwView className="flex-row items-end justify-between gap-3">
        <TwView>
          <Text className="text-xs text-on-surface-variant">{t(personal ? 'lent.amountPersonal' : 'lent.amountPurchase')}</Text>
          <Text weight="bold" className="text-xl" style={{ fontVariant: ['tabular-nums'] }}>
            {row.amount}
          </Text>
        </TwView>
        {row.total ? (
          <TwView className="items-end">
            <Text className="text-xs text-on-surface-variant">{tc('total')}</Text>
            <Text weight="medium" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
              {row.total}
            </Text>
          </TwView>
        ) : null}
      </TwView>
      {showProgress ? (
        <TwView className="gap-1 border-t border-outline pt-2">
          <Progress value={row.paidOff ? 100 : row.paidPercent} indicatorColor="var(--income)" accessibilityLabel={progressLabel ?? t('lent.paid')} />
          {progressLabel || (scheduled && row.remainingLabel) ? (
            <TwView className="flex-row justify-between gap-3">
              {progressLabel ? <Text className="text-xs text-on-surface-variant">{progressLabel}</Text> : null}
              {scheduled && row.remainingLabel ? <Text className="text-xs text-on-surface-variant">{row.remainingLabel}</Text> : null}
            </TwView>
          ) : null}
        </TwView>
      ) : null}
    </TwPressable>
  );
}
