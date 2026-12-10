import * as React from 'react';
import { Linking } from 'react-native';
import { useTranslations } from 'use-intl';
import { Bell, BellOff, CalendarClock, CreditCard, Landmark, LifeBuoy, ReceiptText } from 'lucide-react-native';
import { useQuery } from 'urql';

import { TwView } from '@finnit/ui-native/lib/tw';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useAuth } from '@/contexts/AuthContext';
import { toastError } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useGql } from '@/lib/graphql/runner';
import { useSyncState } from '@/lib/offline/use-sync-state';
import { askPushPermission } from '@/lib/push/push';
import { usePushPermission, useRegisterPush } from '@/lib/push/use-push';

/** Which pushes the user gets, by group (the API's PushPreferences). */
interface PushPreferences {
  cards: boolean;
  payments: boolean;
  banks: boolean;
  movements: boolean;
  /** Admins only: new support requests. */
  support: boolean;
}

type Group = keyof PushPreferences;

const PREFERENCE_FIELDS = 'cards payments banks movements support';
const PUSH_PREFERENCES_QUERY = `query PushPreferences { pushPreferences { ${PREFERENCE_FIELDS} } }`;
const UPDATE_PUSH_PREFERENCES_MUTATION = `mutation UpdatePushPreferences($input: UpdatePushPreferencesInput!) {
  updatePushPreferences(input: $input) { ${PREFERENCE_FIELDS} }
}`;

const GROUPS: { key: Group; icon: typeof Bell; adminOnly?: boolean }[] = [
  { key: 'cards', icon: CreditCard },
  { key: 'payments', icon: CalendarClock },
  { key: 'banks', icon: Landmark },
  { key: 'movements', icon: ReceiptText },
  { key: 'support', icon: LifeBuoy, adminOnly: true },
];

/**
 * Configuración → Notificaciones: the push groups (saved in the account,
 * so they follow the user to every phone; "Soporte" only for admins) and, when the system
 * doesn't let Finnit show them, how to turn them on.
 */
export function PushNotificationsSection() {
  const t = useTranslations('settings.push');
  const l = useLocalizer();
  const gql = useGql();
  const { online } = useSyncState();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { state, refresh } = usePushPermission();
  const register = useRegisterPush();
  const [{ data, error, fetching }] = useQuery<{ pushPreferences: PushPreferences }>({
    query: PUSH_PREFERENCES_QUERY,
    requestPolicy: 'cache-and-network',
  });
  // What the user just changed (shown before the API answers), else the API's.
  const [changed, setPrefs] = React.useState<PushPreferences | null>(null);
  const prefs = changed ?? data?.pushPreferences ?? null;
  const [asking, setAsking] = React.useState(false);

  async function toggle(group: Group, value: boolean) {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, [group]: value });
    try {
      const saved = await gql<{ updatePushPreferences: PushPreferences }>(UPDATE_PUSH_PREFERENCES_MUTATION, {
        input: { [group]: value },
      });
      setPrefs(saved.updatePushPreferences);
    } catch (error) {
      setPrefs(before);
      toastError(t('toasts.saveFailed'), error, l.t);
    }
  }

  async function enable() {
    setAsking(true);
    try {
      if ((await askPushPermission()) === 'granted') {
        const registered = await register();
        if (!registered.ok) toastError(t('toasts.registerFailed'), registered.error, l.t);
      }
      await refresh();
    } catch (error) {
      toastError(t('toasts.registerFailed'), error, l.t);
    } finally {
      setAsking(false);
    }
  }

  const permission = state?.permission;

  return (
    <SettingsSection title={t('section')} icon={Bell} iconColor="var(--brand)">
      {permission === 'denied' ? (
        <SettingRow label={t('denied')} description={t('deniedDescription')} icon={BellOff}>
          <Button variant="outline" size="sm" label={t('openSettings')} onPress={() => void Linking.openSettings()} />
        </SettingRow>
      ) : null}
      {permission === 'undetermined' ? (
        <SettingRow label={t('off')} description={t('offDescription')} icon={BellOff}>
          <Button size="sm" label={t('enable')} disabled={asking} onPress={() => void enable()} />
        </SettingRow>
      ) : null}
      {GROUPS.filter((g) => !g.adminOnly || isAdmin).map(({ key, icon }) => (
        <SettingRow key={key} label={t(key)} description={t(`${key}Description`)} icon={icon}>
          <Switch
            checked={prefs?.[key] ?? true}
            onCheckedChange={(value) => void toggle(key, value)}
            disabled={!online || !prefs}
            accessibilityLabel={t(key)}
          />
        </SettingRow>
      ))}
      {!online ? (
        <TwView className="px-1">
          <Text className="text-xs text-on-surface-variant">{t('offline')}</Text>
        </TwView>
      ) : error && !prefs && !fetching ? (
        <TwView className="px-1">
          <Text className="text-xs text-expense">{t('loadError')}</Text>
        </TwView>
      ) : null}
    </SettingsSection>
  );
}
