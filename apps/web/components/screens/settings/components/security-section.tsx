'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Fingerprint, ShieldCheck } from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import { Switch } from '@finnit/ui/components/ui/switch';

import { PrivacySettings } from '@/components/privacy/privacy-settings';

/** Biometrics (not wired yet) and the privacy PIN. */
export function SecuritySection() {
  const t = useTranslations('settings');
  const [biometrics, setBiometrics] = React.useState(true);
  return (
    <SettingsSection
      title={t('security')}
      icon={ShieldCheck}
      iconColor="var(--tertiary)"
    >
      <SettingRow
        label={t('biometrics')}
        icon={Fingerprint}
        controlId="biometrics"
      >
        <Switch
          id="biometrics"
          checked={biometrics}
          onCheckedChange={setBiometrics}
        />
      </SettingRow>
      <PrivacySettings />
    </SettingsSection>
  );
}
