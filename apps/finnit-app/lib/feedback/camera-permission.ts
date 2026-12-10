import { Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import type { Translate } from '@finnit/core/i18n/translator';
import { toast } from '@finnit/ui-native/components/ui/toaster';

/**
 * Asks for the camera. Refused: a warning that says where to turn it on,
 * with "Abrir ajustes" (the system won't ask again once denied).
 */
export async function cameraAllowed(t: Translate): Promise<boolean> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (permission.granted) return true;
  toast.warning(t('common.permissionDenied.camera'), {
    description: t('common.permissionDenied.cameraHint'),
    actions: [{ label: t('common.permissionDenied.openSettings'), onPress: () => void Linking.openSettings() }],
  });
  return false;
}
