import { useTranslations } from 'use-intl';

import type { ExpenseItem } from '@finnit/core/recurring/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu } from '@/components/shell/actions-menu';
import { KindIcon } from './kind-icon';

/**
 * A recurring expense: what, how often, how much a month and when next.
 * Tapping it opens its detail; its "⋮" has the detail, edit, pause or
 * resume, and delete.
 */
export function ExpenseCard({
  item,
  busy,
  onOpen,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  item: ExpenseItem;
  busy: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations();
  const ta = useTranslations('payments.actions');
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      onPress={onOpen}
      disabled={busy}
      className={cn('gap-3 rounded-2xl border border-outline bg-surface p-4 active:opacity-80')}
    >
      <TwView className="flex-row items-start gap-3">
        <TwView className={cn(!item.active && 'opacity-60')}>
          <KindIcon kind={item.kind} />
        </TwView>
        <TwView className="min-w-0 flex-1 gap-0.5">
          <Text accessibilityRole="header" weight="bold" numberOfLines={1} className="text-base">
            {item.name}
          </Text>
          <Text className="text-xs text-on-surface-variant">
            {t(`finance.recurringKinds.${item.kind}`)} · {item.frequencyLabel}
          </Text>
        </TwView>
        <ActionsMenu
          label={ta('more', { name: item.name })}
          actions={[
            { key: 'detail', label: ta('detail'), icon: 'info.circle', onPress: onOpen },
            { key: 'edit', label: ta('edit'), icon: 'pencil', onPress: onEdit, disabled: busy },
            {
              key: 'toggle',
              label: item.active ? ta('pause') : ta('resume'),
              icon: item.active ? 'pause.circle' : 'play.circle',
              onPress: onToggleActive,
              disabled: busy,
            },
            { key: 'delete', label: ta('delete'), icon: 'trash', onPress: onDelete, destructive: true, disabled: busy },
          ]}
        />
      </TwView>
      <TwView className="flex-row flex-wrap items-end justify-between gap-2">
        <TwView>
          <Text weight="bold" className="text-xl" style={{ fontVariant: ['tabular-nums'] }}>
            {item.amountLabel}
          </Text>
          <Text className="text-xs text-on-surface-variant">{item.monthlyLabel}</Text>
        </TwView>
        <TwView className="flex-row flex-wrap justify-end gap-1">
          {!item.active ? <Badge variant="muted" label={t('recurring.list.paused')} /> : null}
          <Badge variant="outline" label={t(`recurring.trackingModes.${item.trackingMode}.label`)} />
        </TwView>
      </TwView>
      {item.installments ? (
        <TwView className="gap-1">
          <Text className="text-xs text-on-surface-variant">
            {t('recurring.list.installments', { paid: item.installments.paid, total: item.installments.total })}
          </Text>
          <Progress value={item.installments.percent} />
        </TwView>
      ) : null}
      {item.nextDueLabel || item.accountLabel || item.categoryLabel ? (
        <TwView className="gap-0.5 border-t border-outline pt-2">
          {[item.nextDueLabel, item.accountLabel, item.categoryLabel].filter(Boolean).map((line) => (
            <Text key={line} className="text-xs text-on-surface-variant">
              {line}
            </Text>
          ))}
        </TwView>
      ) : null}
    </TwPressable>
  );
}
