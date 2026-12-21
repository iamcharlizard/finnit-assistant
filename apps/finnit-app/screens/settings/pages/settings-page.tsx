import type * as React from 'react';
import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';

import { Screen } from '@/components/shell/screen';

/** The modules of Configuración, each one a screen of its own. */
export type SettingsModule =
  | 'banks'
  | 'finances'
  | 'movements'
  | 'notifications'
  | 'security'
  | 'account'
  | 'appearance'
  | 'help';

/** A Configuración module's screen: back arrow, its title, its sections. */
export function SettingsPage({
  module,
  children,
}: {
  module: SettingsModule;
  children: React.ReactNode;
}) {
  const t = useTranslations('settings.modules');
  return (
    <Screen title={t(`${module}.title`)} back withBottomNav={false}>
      <TwView className="gap-4">{children}</TwView>
    </Screen>
  );
}
