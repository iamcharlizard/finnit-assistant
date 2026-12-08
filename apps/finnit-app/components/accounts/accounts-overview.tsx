import { useTranslations } from 'use-intl';
import { CreditCard, Wallet, type LucideIcon } from 'lucide-react-native';

import type { OverviewTimeline } from '@finnit/core/accounts/all-balance';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Card } from '@finnit/ui-native/components/ui/card';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { AmountsToggle } from '@/lib/privacy/amounts-visibility';

const tabular = { fontVariant: ['tabular-nums' as const] };

function Stat({ icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) {
  return (
    <TwView className="min-w-0 flex-1 gap-1">
      <TwView className="flex-row items-center gap-1.5">
        <Icon icon={icon} size={14} color="--on-surface-variant" />
        <Text numberOfLines={1} className="shrink text-xs text-on-surface-variant">
          {label}
        </Text>
      </TwView>
      <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit className="text-lg" style={tabular}>
        {value}
      </Text>
      {hint ? <Text className="text-xs text-on-surface-variant">{hint}</Text> : null}
    </TwView>
  );
}

/**
 * "Todas las cuentas" (the web's AccountsOverview, today only): what is
 * available across the accounts that count in the total and what is owed
 * on their cards, in the primary currency.
 */
export function AccountsOverview({ timeline }: { timeline: OverviewTimeline }) {
  const t = useTranslations('accounts.overview');
  return (
    <Card className="gap-3">
      <TwView className="flex-row items-start gap-3">
        <TwView className="flex-1 gap-0.5">
          <Text accessibilityRole="header" weight="bold" className="text-base">
            {t('title')}
          </Text>
          <Text className="text-xs text-on-surface-variant">{t('subtitle', { count: timeline.accounts, currency: timeline.currency })}</Text>
        </TwView>
        {/* The same eye as Inicio's balance: hides every amount in the app. */}
        <TwView className="-mt-1 -mr-1">
          <AmountsToggle />
        </TwView>
      </TwView>
      <TwView className="flex-row gap-4">
        <Stat icon={Wallet} label={t('available')} value={timeline.availableClosing} hint={t('movements', { count: timeline.movements })} />
        {timeline.hasDebt ? <Stat icon={CreditCard} label={t('debt')} value={timeline.debtClosing} /> : null}
      </TwView>
    </Card>
  );
}
