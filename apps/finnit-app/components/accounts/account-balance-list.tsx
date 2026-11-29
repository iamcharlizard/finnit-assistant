import * as React from 'react';
import { StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import { useTranslations } from 'use-intl';
import { ChevronRight } from 'lucide-react-native';

import type { AccountBalanceGroup } from '@finnit/core/accounts/balance-list';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Progress } from '@finnit/ui-native/components/ui/progress';
import { Segmented } from '@finnit/ui-native/components/ui/segmented';
import { Text } from '@finnit/ui-native/components/ui/text';
import { SyncPill } from '@finnit/ui-native/components/finance/sync-pill';
import { useAppTheme } from '@finnit/ui-native/theme/theme-root';
import { StickyGroup } from '@/components/shell/sticky';
import { useDisplayPreferences } from '@/lib/preferences/display-preferences';

const tabular = { fontVariant: ['tabular-nums' as const] };

type BalanceTab = 'credit' | 'debit';

/**
 * Every account with what it has (a card: what it owes, how much of the
 * limit and when it is paid), grouped like the stack (the web's
 * AccountBalanceList), in two tabs: credit cards, and debit accounts (with
 * savings and cash). A tap opens the account.
 */
export function AccountBalanceList({
  groups,
  onSelect,
}: {
  groups: readonly AccountBalanceGroup[];
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('accounts.balanceList');
  const { showSyncMode } = useDisplayPreferences();
  const { scheme } = useAppTheme();
  const credit = groups.filter(
    (group) => group.key === 'credit' && group.rows.length > 0,
  );
  const debit = groups.filter(
    (group) => group.key !== 'credit' && group.rows.length > 0,
  );
  const [chosen, setChosen] = React.useState<BalanceTab>('credit');
  // With accounts of only one kind there's nothing to switch.
  const tab: BalanceTab =
    credit.length === 0 ? 'debit' : debit.length === 0 ? 'credit' : chosen;
  const shown = tab === 'credit' ? credit : debit;
  return (
    <TwView className="gap-4">
      <Text accessibilityRole="header" weight="bold" className="px-1 text-base">
        {t('title')}
      </Text>
      {/* The tabs stick under the header while the list scrolls under them. */}
      <StickyGroup
        className="gap-4"
        heading={
          credit.length > 0 && debit.length > 0 ? (
            // The same tabs as every screen; a blur behind them (no border or
            // shadow) keeps the rows passing under them from showing through.
            <TwView className="overflow-hidden rounded-full">
              <BlurView
                style={StyleSheet.absoluteFill}
                intensity={40}
                tint={scheme === 'dark' ? 'dark' : 'light'}
              />
              <Segmented
                accessibilityLabel={t('title')}
                options={[
                  { value: 'credit', label: t('tabs.credit') },
                  { value: 'debit', label: t('tabs.debit') },
                ]}
                value={tab}
                onValueChange={setChosen}
              />
            </TwView>
          ) : null
        }
      >
        {shown.map((group) => (
          <TwView key={group.key} className="gap-2">
            {/* The tab says what they are; only debit with savings needs titles. */}
            {shown.length > 1 ? (
              <Text
                weight="medium"
                className="px-1 text-[11px] uppercase tracking-[0.15em] text-on-surface-variant"
              >
                {group.title}
              </Text>
            ) : null}
            {group.rows.map((row) => (
              <TwPressable
                key={row.id}
                accessibilityRole="button"
                accessibilityLabel={t('open', { name: row.label })}
                onPress={() => onSelect(row.id)}
                className={cn(
                  'gap-2 rounded-[20px] border border-glass-border bg-surface p-4 active:opacity-80',
                  row.archived && 'opacity-70',
                )}
              >
                {/* Name (and detail), amount and chevron centered on one line. */}
                <TwView className="flex-row items-center gap-3">
                  <TwView className="min-w-0 flex-1">
                    <Text weight="medium" numberOfLines={1} className="text-sm">
                      {row.label}
                    </Text>
                    {row.detail || row.archived ? (
                      <Text
                        numberOfLines={1}
                        className="text-xs text-on-surface-variant"
                      >
                        {[row.detail, row.archived ? t('archived') : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    ) : null}
                    {showSyncMode ? (
                      <SyncPill sync={row.sync} className="mt-1.5" />
                    ) : null}
                  </TwView>
                  <TwView className="items-end">
                    <Text
                      weight="bold"
                      className={cn(
                        'text-base',
                        row.tone === 'expense'
                          ? 'text-expense'
                          : 'text-on-background',
                      )}
                      style={tabular}
                    >
                      {row.amount}
                    </Text>
                    <Text className="text-[11px] text-on-surface-variant">
                      {row.caption}
                    </Text>
                  </TwView>
                  <Icon
                    icon={ChevronRight}
                    size={16}
                    color="--on-surface-variant"
                  />
                </TwView>
                {row.usedPercent != null ? (
                  <Progress
                    value={row.usedPercent}
                    accessibilityLabel={row.creditLine ?? row.label}
                    indicatorColor={
                      row.usedPercent >= 90 ? 'var(--expense)' : undefined
                    }
                  />
                ) : null}
                {row.creditLine || row.nextPayment ? (
                  <TwView className="flex-row flex-wrap justify-between gap-x-3">
                    <Text className="text-xs text-on-surface-variant">
                      {row.creditLine ?? ''}
                    </Text>
                    <Text className="text-xs text-on-surface-variant">
                      {row.nextPayment ?? ''}
                    </Text>
                  </TwView>
                ) : null}
              </TwPressable>
            ))}
          </TwView>
        ))}
      </StickyGroup>
    </TwView>
  );
}
