import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { CircleHelp, GraduationCap } from 'lucide-react-native';

import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';

/** Ayuda: "Ver el tutorial de nuevo". */
export function TutorialSection() {
  const to = useTranslations('onboarding.replay');
  const router = useRouter();

  return (
    <SettingsSection
      title={to('section')}
      icon={CircleHelp}
      iconColor="var(--brand)"
    >
      <SettingRow
        label={to('title')}
        description={to('description')}
        icon={GraduationCap}
        onPress={() => router.push('/onboarding')}
      />
    </SettingsSection>
  );
}
