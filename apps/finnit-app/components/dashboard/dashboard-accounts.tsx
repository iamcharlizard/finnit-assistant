import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import {
  ChevronRight,
  CreditCard,
  Landmark,
  PiggyBank,
  Smartphone,
  Wallet,
  type LucideIcon,
} from 'lucide-react-native';

import type {
  DashboardAccount,
  DashboardView,
} from '@finnit/core/dashboard/view';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { SyncPill } from '@finnit/ui-native/components/finance/sync-pill';
import { useColor } from '@finnit/ui-native/theme/theme-root';

import { TextLink } from '@/components/finance/text-link';
import { useCollapsedSection } from '@/lib/dashboard/collapsed-sections';
import { useDisplayPreferences } from '@/lib/preferences/display-preferences';

const ICONS: Record<DashboardAccount['type'], LucideIcon> = {
  debit: Landmark,
  savings: PiggyBank,
  credit: CreditCard,
  cash: Wallet,
  ewallet: Smartphone,
};

/** Each type's color when the account has none of its own (as on the web). */
const TYPE_COLORS: Record<DashboardAccount['type'], string> = {
  debit: 'var(--chart-1)',
  savings: 'var(--chart-3)',
  credit: 'var(--chart-2)',
  cash: 'var(--chart-4)',
  ewallet: 'var(--chart-5)',
};

/**
 * The accounts and their balances (those in the total first), each with
 * how it updates: a row opens the account, "Ver todas" opens Cuentas and
 * the title folds the section (remembered on the device), like the
 * home's other sections. Each account is a card, like the upcoming
 * payments.
 */
export function DashboardAccounts({
  accounts,
  count,
}: {
  accounts: DashboardView['accounts'];
  count: number;
}) {
  const t = useTranslations('dashboard.accounts');
  const { showSyncMode } = useDisplayPreferences();
  const router = useRouter();
  const resolve = useColor();
  const [collapsed, toggle] = useCollapsedSection('accounts');
  const seeAll =
    count > accounts.length ? t('seeAllCount', { count }) : t('seeAll');
  return (
    <TwView>
      <CollapsibleHeading
        title={t('title')}
        collapsed={collapsed}
        onToggle={toggle}
        action={<TextLink href="/accounts" label={seeAll} />}
      />
      <Collapsible open={!collapsed} contentStyle={{ gap: 8 }}>
        {accounts.map((account) => {
          const Glyph = ICONS[account.type];
          const detail = [
            account.last4 ? `•••• ${account.last4}` : null,
            account.excluded ? t('excluded') : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <TwPressable
              key={account.id}
              accessibilityRole="button"
              accessibilityLabel={[
                account.name,
                detail,
                showSyncMode ? account.sync.label : null,
                account.balance,
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={() =>
                router.push({
                  pathname: '/accounts/[accountId]',
                  params: { accountId: account.id },
                })
              }
              className="min-h-11 w-full flex-row items-center gap-3 rounded-2xl border border-glass-border bg-surface p-3 active:bg-accent"
            >
              <TwView
                className="size-12 shrink-0 items-center justify-center rounded-chip"
                style={{
                  backgroundColor: resolve(
                    account.color ?? TYPE_COLORS[account.type],
                  ),
                }}
              >
                <Glyph size={22} color="#ffffff" />
              </TwView>
              <TwView className="min-w-0 flex-1">
                <Text
                  weight="medium"
                  numberOfLines={1}
                  className="text-sm text-on-background"
                >
                  {account.name}
                </Text>
                {detail ? (
                  <Text
                    numberOfLines={1}
                    className="text-xs text-on-surface-variant"
                  >
                    {detail}
                  </Text>
                ) : null}
                {showSyncMode ? (
                  <TwView className="mt-1">
                    <SyncPill sync={account.sync} />
                  </TwView>
                ) : null}
              </TwView>
              <Text
                weight="bold"
                className="text-sm text-on-background"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {account.balance}
              </Text>
              <Icon
                icon={ChevronRight}
                size={16}
                color="--on-surface-variant"
              />
            </TwPressable>
          );
        })}
      </Collapsible>
    </TwView>
  );
}
