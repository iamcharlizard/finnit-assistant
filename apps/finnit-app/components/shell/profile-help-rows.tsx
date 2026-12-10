import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ListChecks, Map as MapIcon } from 'lucide-react-native';

import { Text } from '@finnit/ui-native/components/ui/text';

import { MenuRow as Row } from '@/components/shell/menu-row';
import { guideHref } from '@/lib/onboarding/guide-icons';
import { requestChecklistExpand } from '@/lib/onboarding/onboarding';
import { useOnboarding } from '@/lib/onboarding/use-onboarding';

/** The profile sheet slides away before the next screen opens. */
const DISMISS_DELAY = 350;

/**
 * The profile menu's "Ayuda": "Ver el recorrido" (the welcome slides, then
 * the tour) and "Configurar mi cuenta" (Inicio with "Configura tu cuenta"
 * shown and unfolded, and the guide of its first pending step).
 */
export function ProfileHelpRows() {
  const t = useTranslations('profileMenu.help');
  const router = useRouter();
  const { view, progress, setHidden } = useOnboarding();

  const tour = () => {
    router.back();
    setTimeout(() => router.push('/onboarding'), DISMISS_DELAY);
  };

  const setup = () => {
    if (progress?.checklistHiddenAt) setHidden(false);
    requestChecklistExpand();
    const next = view?.steps.find((step) => !step.done);
    router.back();
    router.navigate('/dashboard');
    if (next) setTimeout(() => router.push(guideHref(next.key)), DISMISS_DELAY);
  };

  return (
    <>
      <Text weight="medium" className="px-3 pb-1 text-label-sm uppercase tracking-widest text-on-surface-variant">
        {t('title')}
      </Text>
      <Row icon={MapIcon} label={t('tour')} hint={t('tourHint')} onPress={tour} />
      <Row
        icon={ListChecks}
        label={t('setup')}
        hint={view && !view.allDone ? t('setupHint', { progress: view.progressLabel }) : t('setupDoneHint')}
        onPress={setup}
      />
    </>
  );
}
