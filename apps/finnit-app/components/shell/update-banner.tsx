import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import { CloudDownload } from 'lucide-react-native';
import { useTranslations } from 'use-intl';

import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { TwView } from '@finnit/ui-native/lib/tw';
import { useElevation } from '@finnit/ui-native/theme/theme-root';

/**
 * "Actualización lista · Reiniciar": an over-the-air update (EAS Update)
 * finished downloading while the app is open. The app never reloads on its
 * own (it would cut a form or a sync short); without a tap the update applies
 * on the next cold start. Renders nothing in builds without updates (Finnit
 * Dev, Expo Go, development), where expo-updates' hook has nothing to report.
 */
export function UpdateBanner() {
  if (__DEV__ || !Updates.isEnabled) return null;
  return <PendingUpdateBanner />;
}

function PendingUpdateBanner() {
  const t = useTranslations('common.appUpdate');
  const insets = useSafeAreaInsets();
  const elevation = useElevation();
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  // "Después" hides it for the update it was shown for; a newer one shows again.
  const [dismissed, setDismissed] = React.useState<string | null>(null);
  const [restarting, setRestarting] = React.useState(false);

  const updateId = downloadedUpdate?.updateId ?? null;
  if (!isUpdatePending || (updateId !== null && dismissed === updateId))
    return null;

  const restart = () => {
    setRestarting(true);
    Updates.reloadAsync().catch(() => setRestarting(false));
  };

  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 8 }]}
    >
      <Animated.View
        entering={FadeInUp}
        exiting={FadeOutUp}
        style={styles.item}
      >
        <TwView
          accessibilityRole="alert"
          className="flex-row items-center gap-3 rounded-2xl border border-outline bg-popover py-2 pl-4 pr-2"
          style={elevation}
        >
          <Icon icon={CloudDownload} size={18} color="--on-surface-variant" />
          <Text className="flex-1 text-sm text-popover-foreground">
            {t('ready')}
          </Text>
          <Button
            variant="ghost"
            size="sm"
            label={t('later')}
            onPress={() => setDismissed(updateId)}
          />
          <Button
            size="sm"
            label={t('restart')}
            disabled={restarting}
            onPress={restart}
          />
        </TwView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { marginHorizontal: 16 },
});
