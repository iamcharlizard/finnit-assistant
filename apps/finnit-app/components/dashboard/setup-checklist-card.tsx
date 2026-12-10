import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { isGuideKey } from '@finnit/core/onboarding/guides';
import { SetupChecklist } from '@finnit/ui-native/components/onboarding/setup-checklist';

import { toastUndoable } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { guideHref } from '@/lib/onboarding/guide-icons';
import { takeChecklistExpand, useOnChecklistExpand } from '@/lib/onboarding/onboarding';
import { useOnboarding } from '@/lib/onboarding/use-onboarding';

/**
 * Inicio's "Configura tu cuenta": the setup steps ticked from the user's
 * data and progress; a step opens its guide. Renders nothing once hidden
 * (`fallback` instead, e.g. the welcome card for an empty Inicio).
 */
export function SetupChecklistCard({ fallback = null }: { fallback?: React.ReactNode }) {
  const t = useTranslations('onboarding.checklist');
  const router = useRouter();
  const l = useLocalizer();
  const { view, skip, undoSkip, setHidden } = useOnboarding();
  // Folded for users who already set things up; their choice wins after.
  // "Configurar mi cuenta" (the header's help) unfolds it, even if asked
  // while the card was hidden.
  const [collapsed, setCollapsed] = React.useState<boolean | null>(() => (takeChecklistExpand() ? false : null));
  useOnChecklistExpand(() => setCollapsed(false));

  if (!view || !view.visible) return <>{fallback}</>;

  const hide = () => {
    setHidden(true);
    // Showing it again puts it back exactly as it was.
    toastUndoable(t('hiddenTitle'), async () => setHidden(false), l.t, { description: t('hiddenHint') });
  };

  return (
    <SetupChecklist
      title={t('title')}
      subtitle={t('subtitle')}
      progressLabel={view.progressLabel}
      done={view.done}
      total={view.total}
      steps={view.steps}
      collapsed={collapsed ?? view.collapsedByDefault}
      onToggleCollapsed={() => setCollapsed(!(collapsed ?? view.collapsedByDefault))}
      onStepPress={(key) => router.push(guideHref(key))}
      onSkip={(key) => (isGuideKey(key) ? skip(key) : undefined)}
      onUndoSkip={(key) => (isGuideKey(key) ? undoSkip(key) : undefined)}
      onHide={hide}
      labels={{
        collapse: t('collapse'),
        expand: t('expand'),
        hide: t('hide'),
        skipped: t('skipped'),
        undoSkip: t('undoSkip'),
      }}
      completed={
        view.allDone
          ? { title: t('completedTitle'), body: t('completedBody'), closeLabel: t('close'), onClose: () => setHidden(true) }
          : null
      }
    />
  );
}
