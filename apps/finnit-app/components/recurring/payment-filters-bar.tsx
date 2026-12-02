import * as React from 'react';
import { ScrollView } from 'react-native';
import { useTranslations } from 'use-intl';
import { CreditCard, Search, Shapes } from 'lucide-react-native';

import type { RecurringKind } from '@finnit/core/finance/types';
import type { PaymentFilters } from '@finnit/core/recurring/payment-filters';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Sheet } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { MenuButton } from '@/components/filters/menu-button';

type Menu = 'kind' | 'account';

/**
 * "Pagos" → Pagos: a search, "Mostrar pagados" (off: what is still to pay
 * or to reconcile) and the kinds and accounts the payments have.
 */
export function PaymentFiltersBar({
  filters,
  onChange,
  kinds,
  accounts,
  count,
}: {
  filters: PaymentFilters;
  onChange: (next: PaymentFilters) => void;
  kinds: RecurringKind[];
  accounts: { value: string; label: string }[];
  count: number;
}) {
  const t = useTranslations();
  const tf = useTranslations('payments.filters');
  const [menu, setMenu] = React.useState<Menu | null>(null);
  const set = (patch: Partial<PaymentFilters>) => onChange({ ...filters, ...patch });
  const toggle = <T extends string>(list: T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const narrowed = filters.kinds.length > 0 || filters.accounts.length > 0 || filters.q.trim() !== '';

  return (
    <TwView className="gap-3">
      <Input icon={Search} placeholder={tf('search')} accessibilityLabel={tf('searchLabel')} value={filters.q} onChangeText={(q) => set({ q })} returnKeyType="search" />
      <TwView className="flex-row items-center gap-2">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flex: 1 }}>
          {kinds.length > 1 ? <MenuButton icon={Shapes} label={tf('kinds')} count={filters.kinds.length} onPress={() => setMenu('kind')} /> : null}
          {accounts.length > 1 ? <MenuButton icon={CreditCard} label={tf('accounts')} count={filters.accounts.length} onPress={() => setMenu('account')} /> : null}
        </ScrollView>
        <TwView className="flex-row items-center gap-2">
          <Text className="text-sm">{tf('showPaid')}</Text>
          <Switch checked={filters.showPaid} onCheckedChange={(showPaid) => set({ showPaid })} accessibilityLabel={tf('showPaid')} />
        </TwView>
      </TwView>
      {narrowed ? (
        <TwView className="flex-row items-center justify-between gap-2">
          <Button variant="ghost" size="sm" label={tf('clear')} onPress={() => onChange({ ...filters, q: '', kinds: [], accounts: [] })} />
          <Text className="text-xs text-on-surface-variant">{tf('count', { count })}</Text>
        </TwView>
      ) : null}

      {menu ? (
        <Sheet open onOpenChange={(open) => !open && setMenu(null)} title={tf(menu === 'kind' ? 'kinds' : 'accounts')} closeLabel={t('common.close')}>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 4, paddingBottom: 8 }}>
            {menu === 'kind'
              ? kinds.map((kind) => (
                  <TwView key={kind} className="px-1 py-2">
                    <Checkbox
                      label={t(`finance.recurringKinds.${kind}`)}
                      checked={filters.kinds.includes(kind)}
                      onCheckedChange={(on) => set({ kinds: toggle(filters.kinds, kind, on) })}
                    />
                  </TwView>
                ))
              : accounts.map((account) => (
                  <TwView key={account.value} className="px-1 py-2">
                    <Checkbox
                      label={account.label}
                      checked={filters.accounts.includes(account.value)}
                      onCheckedChange={(on) => set({ accounts: toggle(filters.accounts, account.value, on) })}
                    />
                  </TwView>
                ))}
          </ScrollView>
          <Button variant="secondary" label={tf('apply')} onPress={() => setMenu(null)} />
        </Sheet>
      ) : null}
    </TwView>
  );
}
