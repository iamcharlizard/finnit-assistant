import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Camera, CloudOff, Image as ImageIcon, ScanLine } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { useToken } from '@finnit/ui-native/theme/theme-root';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { FormSheetScreen } from '@/components/shell/form-sheet';
import { cameraAllowed } from '@/lib/feedback/camera-permission';
import type { LocalFile } from '@/lib/files/upload';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useScreenshotReader } from '@/lib/screenshots/use-screenshot-reader';

/** The screenshot as the upload takes it. */
function toFile(asset: ImagePicker.ImagePickerAsset): LocalFile {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  return { uri: asset.uri, name: asset.fileName ?? `screenshot.${mimeType.split('/')[1] ?? 'jpg'}`, mimeType };
}

/**
 * "Importar captura" (the web's ScreenshotImportFlow, first half): pick a
 * screenshot of the bank app's movement list, upload it and wait while the
 * server reads it, then on to its review. Offline it stays on the phone
 * and is read once the connection is back (a notification says so).
 */
export function ScreenshotImportScreen() {
  const t = useTranslations('screenshots');
  const router = useRouter();
  const tint = useToken('--brand-ink');
  const l = useLocalizer();
  const { state, read, reset, keepWaiting } = useScreenshotReader();

  React.useEffect(() => {
    if (state.phase === 'ready') router.replace({ pathname: '/screenshot/[id]', params: { id: state.id } });
  }, [state, router]);

  async function pick(source: 'camera' | 'library') {
    // The original pixels: the server reads small print.
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
    if (source === 'camera' && !(await cameraAllowed(l.t))) return;
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled && result.assets[0]) void read(toFile(result.assets[0]));
  }

  const close = () => {
    reset();
    router.back();
  };

  const title =
    state.phase === 'reading' || state.phase === 'ready'
      ? t('titles.reading')
      : state.phase === 'failed'
        ? t('titles.failed')
        : t('titles.capture');

  let body: React.ReactNode;
  if (state.phase === 'queued') {
    body = (
      <TwView className="items-center gap-3 py-8">
        <Icon icon={CloudOff} size={36} color="--on-surface-variant" />
        <Text weight="medium" className="text-center text-base">
          {t('mobile.queued.title')}
        </Text>
        <Text className="text-center text-sm text-on-surface-variant">{t('mobile.queued.hint')}</Text>
        <Button label={t('actions.close')} onPress={() => router.back()} className="w-full" />
      </TwView>
    );
  } else if (state.phase === 'uploading' || state.phase === 'reading' || state.phase === 'ready') {
    body = (
      <TwView className="items-center gap-3 py-8">
        <ActivityIndicator color={tint} />
        <Text weight="medium" className="text-base">
          {state.phase === 'uploading' ? t('uploading') : t('reading')}
        </Text>
        {state.phase !== 'uploading' ? <Text className="text-center text-sm text-on-surface-variant">{t('readingHint')}</Text> : null}
        {state.phase === 'reading' ? <Button variant="ghost" label={t('cancel')} onPress={reset} /> : null}
      </TwView>
    );
  } else if (state.phase === 'failed' && state.id !== null) {
    body = (
      <TwView className="gap-3 py-4">
        <Text accessibilityRole="alert" className="text-sm text-on-surface-variant">
          {t(`failed.${state.reason as 'readFailed' | 'timeout' | 'discarded' | 'alreadyConfirmed'}`)}
        </Text>
        {state.reason === 'timeout' ? <Button label={t('actions.keepWaiting')} onPress={keepWaiting} className="w-full" /> : null}
        {state.reason === 'readFailed' || state.reason === 'timeout' ? (
          <Button
            variant="outline"
            label={t('actions.manual')}
            onPress={() => {
              reset();
              router.replace({ pathname: '/new-entry', params: { action: 'expense' } });
            }}
            className="w-full"
          />
        ) : null}
        {state.reason !== 'alreadyConfirmed' ? <Button variant="outline" label={t('actions.otherPhoto')} onPress={reset} className="w-full" /> : null}
        <Button variant="ghost" label={t('actions.close')} onPress={close} />
      </TwView>
    );
  } else {
    body = (
      <TwView className="gap-4">
        <TwView className="items-center gap-2 rounded-card border border-dashed border-outline px-6 py-8">
          <Icon icon={ScanLine} size={36} color="--brand-ink" />
          <Text weight="medium" className="text-center text-base">
            {t('picker.title')}
          </Text>
          <Text className="text-center text-xs text-on-surface-variant">{t('picker.tips')}</Text>
          <Text className="text-center text-xs text-on-surface-variant">{t('picker.hint')}</Text>
        </TwView>
        {state.phase === 'failed' ? (
          <Text accessibilityRole="alert" className="text-sm text-expense">
            {t(`errors.${state.reason as 'uploadTooLarge' | 'uploadInvalid' | 'uploadFailed'}`)}
          </Text>
        ) : null}
        <Button icon={ImageIcon} label={t('mobile.library')} onPress={() => void pick('library')} className="w-full" />
        <Button variant="outline" icon={Camera} label={t('mobile.camera')} onPress={() => void pick('camera')} className="w-full" />
      </TwView>
    );
  }

  return (
    <FormSheetScreen title={title} back={{ kind: 'close', label: t('actions.close'), onPress: close }}>
      {body}
    </FormSheetScreen>
  );
}
