import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Eye, EyeOff, Lock, LockKeyhole, X } from 'lucide-react-native';

import type { TransactionDetailView } from '@finnit/core/transaction-detail/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

const AMOUNT_COLOR = {
  income: 'text-income',
  expense: 'text-expense',
  neutral: 'text-on-background',
} as const;

/** The same soft backgrounds as the movement's card in the lists. */
const TONE_BG = {
  income: 'bg-tone-income',
  expense: 'bg-tone-expense',
  transfer: 'bg-tone-transfer',
} as const;

/** The type's pill: a deeper fill of the same color, with its ink. */
const TONE_PILL = {
  income: { box: 'bg-tone-income-strong', ink: 'text-tone-income-ink' },
  expense: { box: 'bg-tone-expense-strong', ink: 'text-tone-expense-ink' },
  transfer: { box: 'bg-tone-transfer-strong', ink: 'text-tone-transfer-ink' },
} as const;

/**
 * The top of the movement's detail: type and state, name (with a lock when
 * private), amount, day and account, on the card's soft color. A private
 * movement hides its original text until "Ver original".
 */
export function TransactionSummary({
  view,
  onUnlock,
  onClose,
}: {
  view: TransactionDetailView;
  /** The round X: closes the sheet. */
  onClose: () => void;
  /** The original is behind the privacy PIN: ask for it. */
  onUnlock: () => void;
}) {
  const t = useTranslations();
  const [revealed, setRevealed] = React.useState(false);
  const tone = view.cancelled
    ? null
    : view.counterpart
      ? 'transfer'
      : view.variant === 'neutral'
        ? null
        : view.variant;
  return (
    <TwView
      className={cn(
        'items-center gap-2 rounded-[24px] border border-outline px-5 pb-6 pt-4',
        tone ? TONE_BG[tone] : 'bg-surface',
      )}
    >
      {/* Type and state; the round X sits in the card's corner. */}
      <TwView className="w-full flex-row items-start justify-between gap-3 pr-10">
        <TwView className="min-w-0 flex-1 flex-row flex-wrap items-center gap-2">
          <TwView
            className={cn(
              'rounded-full px-3 py-1',
              tone ? TONE_PILL[tone].box : 'bg-track',
            )}
          >
            <Text
              weight="medium"
              className={cn(
                'text-[11px] uppercase tracking-widest',
                tone ? TONE_PILL[tone].ink : 'text-on-surface-variant',
              )}
            >
              {view.typeLabel}
            </Text>
          </TwView>
          {view.cancelled ? (
            <Badge variant="muted" label={t('finance.cancelled')} />
          ) : view.pending ? (
            <Badge variant="highlight" label={t('finance.pending')} />
          ) : view.inProcess ? (
            <Badge variant="highlight" label={t('finance.inProcess')} />
          ) : null}
          {view.isPrivate ? (
            <Badge variant="outline" label={t('transaction.private')} />
          ) : null}
        </TwView>
      </TwView>
      <TwView className="mt-3 flex-row items-center justify-center gap-2">
        {view.isPrivate ? (
          <Icon icon={Lock} size={18} color="--on-surface-variant" />
        ) : null}
        <Text
          accessibilityRole="header"
          weight="bold"
          className="shrink text-center text-xl"
        >
          {view.title}
        </Text>
      </TwView>
      <Text
        weight="bold"
        className={cn('text-center text-[36px]', AMOUNT_COLOR[view.variant])}
        style={{
          fontVariant: ['tabular-nums'],
          lineHeight: 44,
          ...(view.cancelled
            ? { textDecorationLine: 'line-through', opacity: 0.6 }
            : null),
        }}
      >
        {view.amount}
      </Text>
      {/* A transfer: where the money went, then the day; otherwise the day and the account. */}
      {view.counterpart ? (
        <Text
          weight="medium"
          className="text-center text-sm text-on-background"
        >
          {view.counterpart.route}
        </Text>
      ) : null}
      <Text className="text-center text-sm text-on-surface-variant">
        {view.counterpart
          ? view.dateLabel
          : [view.dateLabel, view.accountLabel].join(' · ')}
      </Text>
      {view.isPrivate ? (
        <TwView className="mt-2 w-full gap-2 border-t border-outline pt-3">
          <Text className="text-xs text-on-surface-variant">
            {t('transaction.privateHint')}
          </Text>
          {view.originalLocked ? (
            <>
              <Button
                variant="outline"
                size="sm"
                icon={LockKeyhole}
                label={t('transaction.showOriginal')}
                className="self-start"
                onPress={onUnlock}
              />
              <Text className="text-xs text-on-surface-variant">
                {t('transaction.originalLocked')}
              </Text>
            </>
          ) : view.original ? (
            <>
              <Button
                variant="outline"
                size="sm"
                icon={revealed ? EyeOff : Eye}
                label={
                  revealed
                    ? t('transaction.hideOriginal')
                    : t('transaction.showOriginal')
                }
                className="self-start"
                onPress={() => setRevealed((r) => !r)}
              />
              {revealed ? (
                <Text className="rounded-input bg-track p-3 text-sm">
                  {view.original}
                </Text>
              ) : null}
            </>
          ) : null}
        </TwView>
      ) : null}
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
        onPress={onClose}
        hitSlop={8}
        className="size-9 items-center justify-center rounded-full border border-outline bg-surface active:bg-accent"
        style={{ position: 'absolute', top: 10, right: 10 }}
      >
        <Icon icon={X} size={18} color="--on-surface-variant" />
      </TwPressable>
    </TwView>
  );
}
