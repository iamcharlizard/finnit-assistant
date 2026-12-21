import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { BookOpen, ListChecks } from 'lucide-react-native';

import { availableGuides } from '@finnit/core/onboarding/guides';
import { SettingRow } from '@finnit/ui-native/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui-native/components/settings/settings-section';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { GUIDE_ICONS, guideHref } from '@/lib/onboarding/guide-icons';
import { useOnboarding } from '@/lib/onboarding/use-onboarding';

/**
 * Ayuda → Guías: every "Configura tu cuenta" guide this user has, and
 * showing the checklist on Inicio again once it was hidden.
 */
export function GuidesSection() {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const { ctx, progress, setHidden } = useOnboarding();

  return (
    <SettingsSection
      title={t('help.guidesSection')}
      icon={BookOpen}
      iconColor="var(--brand)"
    >
      <Text className="text-sm text-on-surface-variant">
        {t('help.guidesDescription')}
      </Text>
      {availableGuides(ctx).map((guide) => (
        <SettingRow
          key={guide.key}
          label={t(`guides.${guide.key}.title`)}
          description={t(`guides.${guide.key}.summary`)}
          icon={GUIDE_ICONS[guide.icon].icon}
          onPress={() => router.push(guideHref(guide.key))}
        />
      ))}
      {progress?.checklistHiddenAt ? (
        <SettingRow
          label={t('help.showChecklist')}
          icon={ListChecks}
          onPress={() => {
            setHidden(false);
            toast.success(t('help.checklistShown'));
          }}
        />
      ) : null}
    </SettingsSection>
  );
}
