import * as Application from 'expo-application';
import * as Updates from 'expo-updates';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { appInfoView, type RunningApp } from '@finnit/core/app-info/view';

import { APP_VARIANT } from '@/lib/app-variant';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** What this install runs; fixed for the whole launch, so read once. */
function runningApp(): RunningApp {
  return {
    version: Application.nativeApplicationVersion,
    build: Application.nativeBuildVersion,
    variant: APP_VARIANT.variant,
    development: __DEV__,
    updatesEnabled: Updates.isEnabled,
    embedded: Updates.isEmbeddedLaunch,
    updateId: Updates.updateId,
    updateCreatedAt: Updates.createdAt,
    channel: Updates.channel,
  };
}

const RUNNING = runningApp();

/**
 * Settings footer: the binary's version and build ("Finnit 1.1.0 (12)") and
 * the JavaScript it runs ("Actualización 3f2a1c · 5 dic", "incluida en la
 * app", or the local build / development), so a tester can say what they have.
 */
export function AboutFooter() {
  const view = appInfoView(RUNNING, useLocalizer());
  return (
    <TwView className="items-center gap-0.5">
      <Text
        selectable
        weight="medium"
        className="text-center text-[11px] text-on-surface-variant"
      >
        {view.version}
      </Text>
      <Text
        selectable
        className="text-center text-[11px] text-on-surface-variant"
      >
        {view.update}
      </Text>
    </TwView>
  );
}
