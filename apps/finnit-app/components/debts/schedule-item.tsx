import { useTranslations } from 'use-intl';

import type { ScheduleRow, ScheduleRowStatus } from '@finnit/core/debts/detail-view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge, type BadgeVariant } from '@finnit/ui-native/components/ui/badge';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';

const STATUS_VARIANT: Record<ScheduleRowStatus, BadgeVariant> = {
  paid: 'income',
  historical: 'muted',
  upcoming: 'outline',
  overdue: 'expense',
  skipped: 'muted',
  projected: 'outline',
};

/** What can be done with one payment of the loan (each shown only when set). */
export interface ScheduleItemActions {
  onPay?: () => void;
  onReschedule?: () => void;
  onEdit?: () => void;
  onLink?: () => void;
  onOpenMovement?: () => void;
  onUnlink?: () => void;
  /** A personal loan's payment with money on it: "Reabrir" moves that money to another payment. */
  onReopen?: () => void;
  /** What it covers (the purchases' installments). */
  onParts?: () => void;
}

/**
 * One payment of the loan's table, compact: number, date (and the one it
 * was moved from), amount (and what is paid of it, with a bar), status, and one "⋮"
 * with its actions (what it covers among them).
 */
export function ScheduleItem({
  row,
  first,
  statusLabel,
  actions,
}: {
  row: ScheduleRow;
  first: boolean;
  statusLabel: string;
  actions: ScheduleItemActions;
}) {
  const t = useTranslations('debts.detail');
  const tl = useTranslations('debts.links');
  const tc = useTranslations('debts.chargeSchedule');
  const tr = useTranslations('recurring.actions');
  const menu: MenuAction[] = [
    ...(actions.onPay ? [{ key: 'pay', label: t('payThis'), icon: 'banknote' as const, onPress: actions.onPay }] : []),
    ...(actions.onParts ? [{ key: 'parts', label: tc('concepts.action'), icon: 'list.bullet' as const, onPress: actions.onParts }] : []),
    ...(actions.onEdit ? [{ key: 'edit', label: t('editInstallment.action'), icon: 'pencil' as const, onPress: actions.onEdit }] : []),
    ...(actions.onReschedule ? [{ key: 'reschedule', label: t('reschedule'), icon: 'calendar.badge.clock' as const, onPress: actions.onReschedule }] : []),
    ...(actions.onLink ? [{ key: 'link', label: tl('linkPaid'), icon: 'link' as const, onPress: actions.onLink }] : []),
    ...(actions.onOpenMovement ? [{ key: 'movement', label: tl('viewMovement'), icon: 'doc.text' as const, onPress: actions.onOpenMovement }] : []),
    ...(actions.onReopen ? [{ key: 'reopen', label: tr('reopen'), icon: 'arrow.uturn.backward' as const, onPress: actions.onReopen }] : []),
    ...(actions.onUnlink ? [{ key: 'unlink', label: tl('unlink.action'), icon: 'xmark.circle' as const, onPress: actions.onUnlink, destructive: true }] : []),
  ];
  return (
    <TwView className={cn('flex-row items-center gap-2 py-1.5', !first && 'border-t border-glass-border')}>
      <Text className="w-6 text-xs text-on-surface-variant">{row.number}</Text>
      <TwView className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-sm">
          {row.dateLabel}
        </Text>
        {row.originalDateLabel ? (
          <Text numberOfLines={1} className="text-[11px] text-on-surface-variant line-through">
            {row.originalDateLabel}
          </Text>
        ) : null}
      </TwView>
      <TwView className="items-end gap-0.5">
        <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
          {row.amountLabel}
        </Text>
        {row.partialLabel ? (
          <>
            <Text className="text-[11px] text-on-surface-variant">{row.partialLabel}</Text>
            <Progress
              value={row.amount > 0 ? (row.paidAmount / row.amount) * 100 : 0}
              className="h-1.5 w-24"
              accessibilityLabel={row.partialLabel}
            />
          </>
        ) : null}
        <Badge variant={STATUS_VARIANT[row.status]} label={statusLabel} />
      </TwView>
      {menu.length > 0 ? <ActionsMenu label={t('rowActions', { number: row.number })} actions={menu} /> : <TwView className="w-10" />}
    </TwView>
  );
}
