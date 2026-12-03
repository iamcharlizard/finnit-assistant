'use client';

import { useTranslations } from 'next-intl';
import { ArrowLeftRight, RefreshCw, Shapes, Tags, Text } from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import { Switch } from '@finnit/ui/components/ui/switch';

import { useDisplayPreferences } from '@/components/preferences/display-preferences';

import { SettingsLink } from './settings-link';

/** Categories, automatic names, "Por clasificar" and how movements show. */
export function MovementsSection() {
  const t = useTranslations('settings');
  const display = useDisplayPreferences();
  return (
    <SettingsSection
      title={t('movements')}
      icon={Tags}
      iconColor="var(--highlight)"
    >
      <SettingsLink
        href="/settings/categories"
        label={t('categories')}
        description={t('categoriesDescription')}
        icon={Shapes}
      />
      <SettingsLink
        href="/settings/aliases"
        label={t('aliases')}
        description={t('aliasesDescription')}
        icon={Text}
      />
      <SettingsLink
        href="/history?review=1"
        label={t('categorize')}
        description={t('categorizeDescription')}
        icon={Tags}
      />
      <SettingRow
        label={t('compactTransfers')}
        description={t('compactTransfersDescription')}
        icon={ArrowLeftRight}
        controlId="compact-transfers"
      >
        <Switch
          id="compact-transfers"
          checked={display.compactTransfers}
          onCheckedChange={display.setCompactTransfers}
        />
      </SettingRow>
      <SettingRow
        label={t('showSyncMode')}
        description={t('showSyncModeDescription')}
        icon={RefreshCw}
        controlId="show-sync-mode"
      >
        <Switch
          id="show-sync-mode"
          checked={display.showSyncMode}
          onCheckedChange={display.setShowSyncMode}
        />
      </SettingRow>
    </SettingsSection>
  );
}
