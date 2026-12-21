'use client';

import { useTranslations } from 'next-intl';
import { Code } from 'lucide-react';

import { SettingsSection } from '@finnit/ui/components/settings/settings-section';

import { DEVELOPERS_HREF } from '@finnit/core/nav/sections';

import { SettingsLink } from './settings-link';

/** Ajustes → Desarrolladores: API keys, sessions and test pushes (admins too). */
export function DevelopersSection() {
  const t = useTranslations('developers');
  return (
    <SettingsSection
      title={t('title')}
      icon={Code}
      iconColor="var(--highlight)"
    >
      <SettingsLink
        href={DEVELOPERS_HREF}
        label={t('title')}
        description={t('settingsDescription')}
        icon={Code}
      />
    </SettingsSection>
  );
}
