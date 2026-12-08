import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { MapPinOff } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';

/** A route the app doesn't have (an old or mistyped link): say so and go home. */
export default function NotFoundScreen() {
  const t = useTranslations('errors');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <TwView
        className="flex-1 justify-center bg-background px-5"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <EmptyState
          icon={MapPinOff}
          title={t('notFoundTitle')}
          description={t('notFoundDescription')}
          action={{ label: t('notFoundAction'), onPress: () => router.replace('/') }}
        />
      </TwView>
    </>
  );
}
