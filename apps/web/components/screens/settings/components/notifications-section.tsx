'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { BellRing } from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import { Switch } from '@finnit/ui/components/ui/switch';

/** Movement and weekly summary notifications (not wired yet). */
export function NotificationsSection() {
  const t = useTranslations('settings');
  const [toggles, setToggles] = React.useState({
    transactions: true,
    weeklySummary: false,
  });
  return (
    <SettingsSection
      title={t('notifications')}
      icon={BellRing}
      iconColor="#6c72cb"
    >
      <SettingRow
        label={t('transactions')}
        description={t('transactionsDescription')}
        controlId="tx-notif"
      >
        <Switch
          id="tx-notif"
          checked={toggles.transactions}
          onCheckedChange={(v) =>
            setToggles((s) => ({ ...s, transactions: v }))
          }
        />
      </SettingRow>
      <SettingRow
        label={t('weeklySummary')}
        description={t('weeklySummaryDescription')}
        controlId="weekly"
      >
        <Switch
          id="weekly"
          checked={toggles.weeklySummary}
          onCheckedChange={(v) =>
            setToggles((s) => ({ ...s, weeklySummary: v }))
          }
        />
      </SettingRow>
    </SettingsSection>
  );
}
