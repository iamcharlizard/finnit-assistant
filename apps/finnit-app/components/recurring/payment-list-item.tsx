import { useTranslations } from 'use-intl';
import { Check, CircleHelp, Link2, RotateCcw, SkipForward, X } from 'lucide-react-native';

import type { PaymentAction } from '@finnit/core/recurring/types';
import type { PaymentItem, PaymentStatus, ReconcileState } from '@finnit/core/recurring/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { KindIcon } from './kind-icon';

const ACTION_ICONS = { pay: Check, skip: SkipForward, reopen: RotateCcw, link: Link2, confirm: Check, dismiss: X };

function StatusBadge({ status, overdue, withoutExpense }: { status: PaymentStatus; overdue: boolean; withoutExpense: boolean }) {
  const t = useTranslations('recurring.status');
  switch (status) {
    case 'paid':
      return withoutExpense ? <Badge variant="highlight" label={t('paidWithoutExpense')} /> : <Badge variant="income" label={t('paid')} />;
    case 'skipped':
      return <Badge variant="muted" label={t('skipped')} />;
    case 'missed':
      return <Badge variant="expense" label={overdue ? t('overdue') : t('missed')} />;
    case 'reminder':
      return <Badge variant="highlight" label={t('reminder')} />;
    default:
      return <Badge variant="outline" label={t('upcoming')} />;
  }
}

/** "Conciliación pendiente": which case, in place of the status. */
function ReconcileBadge({ state }: { state: ReconcileState }) {
  const t = useTranslations('recurring.reconcile');
  return <Badge variant={state === 'toRecord' ? 'expense' : 'highlight'} label={t(state)} />;
}

/** A due payment with its status and what can be done with it. */
export function PaymentListItem({
  item,
  busy,
  onAction,
  onOpen,
}: {
  item: PaymentItem;
  busy: boolean;
  onAction: (action: PaymentAction) => void;
  /** Tapping the payment opens its recurring expense (or loan). */
  onOpen?: () => void;
}) {
  const t = useTranslations('recurring');
  const details = [item.accountLabel, item.dateLabel].filter(Boolean).join(' · ');
  return (
    <TwView className={cn('gap-3 rounded-2xl border border-outline bg-surface p-3', item.status === 'skipped' && 'opacity-75')}>
      <TwPressable
        accessibilityRole={onOpen ? 'button' : undefined}
        accessibilityLabel={onOpen ? item.name : undefined}
        disabled={!onOpen}
        onPress={onOpen}
        className="flex-row items-start gap-3 active:opacity-70"
      >
        <KindIcon kind={item.kind} />
        <TwView className="min-w-0 flex-1 gap-1">
          <TwView className="flex-row items-start justify-between gap-2">
            <Text weight="medium" numberOfLines={1} className={cn('min-w-0 flex-1 text-sm', item.status === 'skipped' && 'line-through')}>
              {item.name}
            </Text>
            <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
              {item.amountLabel}
            </Text>
          </TwView>
          <Text className="text-xs text-on-surface-variant">{details}</Text>
          {item.paidLabel ? (
            <TwView className="gap-1">
              <Text className="text-xs text-on-surface-variant">{item.paidLabel}</Text>
              <Progress value={item.progress * 100} className="h-1.5" accessibilityLabel={item.paidLabel} />
            </TwView>
          ) : null}
          {item.reconcile ? (
            <ReconcileBadge state={item.reconcile} />
          ) : (
            <StatusBadge status={item.status} overdue={item.overdue} withoutExpense={item.paidWithoutExpense} />
          )}
        </TwView>
      </TwPressable>
      {item.match ? (
        <TwView className="gap-1 rounded-xl bg-track p-3">
          <TwView className="flex-row items-start gap-2">
            <Icon icon={CircleHelp} size={16} color="--on-surface-variant" />
            <Text className="flex-1 text-sm">{t('reconcile.matchQuestion', { label: item.match.label })}</Text>
          </TwView>
          <Text className="text-xs text-on-surface-variant">
            {t(item.match.reason === 'currency' ? 'reconcile.matchCurrency' : 'reconcile.matchAmount')}
          </Text>
        </TwView>
      ) : item.reconcile === 'toRecord' ? (
        <Text className="px-1 text-xs text-on-surface-variant">{t('reconcile.toRecordHint')}</Text>
      ) : null}
      {item.actions.length > 0 ? (
        <TwView className="flex-row flex-wrap items-center justify-end gap-2">
          {item.actions.map((action) => (
            <Button
              key={action}
              size="sm"
              variant={action === 'pay' || action === 'link' || action === 'confirm' ? 'secondary' : 'outline'}
              icon={ACTION_ICONS[action]}
              disabled={busy}
              onPress={() => onAction(action)}
              label={t(`actions.${action}`)}
              accessibilityLabel={t(`actions.${action}Label`, { name: item.name })}
            />
          ))}
        </TwView>
      ) : null}
    </TwView>
  );
}
