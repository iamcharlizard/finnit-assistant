import * as React from 'react';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import {
  CalendarDays,
  Landmark,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { GuidePage } from '@finnit/ui-native/components/onboarding/guide-page';
import { Pager } from '@finnit/ui-native/components/onboarding/pager';

import { useBankSyncState } from '@/lib/banks/bank-sync-available';
import { markOnboardingSeen, requestTour } from '@/lib/onboarding/onboarding';
import { useOnboardingProgress } from '@/lib/onboarding/progress-store';

interface Slide {
  key: 'welcome' | 'money' | 'calendar' | 'privacy';
  icon: LucideIcon;
  /** Icon color and its tinted circle. */
  tone: `--${string}`;
  circle: string;
}

const SLIDES: Slide[] = [
  {
    key: 'welcome',
    icon: Sparkles,
    tone: '--brand-ink',
    circle: 'bg-brand-ink-10',
  },
  { key: 'money', icon: Landmark, tone: '--income', circle: 'bg-income-10' },
  {
    key: 'calendar',
    icon: CalendarDays,
    tone: '--violet-ink',
    circle: 'bg-violet-ink-10',
  },
  {
    key: 'privacy',
    icon: ShieldCheck,
    tone: '--highlight',
    circle: 'bg-highlight-10',
  },
];

/** How long the modal takes to close before the tour starts over the tabs. */
const DISMISS_DELAY = 450;

/**
 * First-run welcome: four slides about what Finnit does, then the choice
 * of a guided tour over the real screens. Seen once per user (this
 * device and the server; also when skipped); Ajustes can show it again.
 */
export function OnboardingScreen() {
  const t = useTranslations('onboarding');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mark } = useOnboardingProgress();
  // Bank sync not surely on: the money slide doesn't talk about banks.
  const manual = useBankSyncState() !== 'on';
  const [index, setIndex] = React.useState(0);
  const last = index === SLIDES.length - 1;

  const close = (tour: boolean) => {
    void markOnboardingSeen();
    // The server too, so other devices don't show it again (queued offline).
    mark({ kind: 'welcome' });
    if (router.canGoBack()) router.back();
    else router.replace('/dashboard');
    if (tour) setTimeout(requestTour, DISMISS_DELAY);
  };

  const textOf = (slide: Slide) =>
    slide.key === 'money' && manual
      ? { title: t('slides.money.titleManual'), body: t('slides.money.bodyManual') }
      : { title: t(`slides.${slide.key}.title`), body: t(`slides.${slide.key}.body`) };

  return (
    <TwView
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 16 }}
    >
      <TwView className="h-14 flex-row items-center justify-end px-4">
        {last ? null : (
          <Button
            variant="ghost"
            size="sm"
            label={t('skip')}
            onPress={() => close(false)}
          />
        )}
      </TwView>

      <Pager
        pages={SLIDES}
        keyOf={(slide) => slide.key}
        onIndexChange={setIndex}
        size="lg"
        stepLabel={(current, total) => t('stepOf', { current, total })}
        backLabel={t('back')}
        nextLabel={t('next')}
        renderPage={(slide) => (
          <GuidePage
            size="lg"
            icon={slide.icon}
            tone={slide.tone}
            circleClassName={slide.circle}
            {...textOf(slide)}
          />
        )}
        lastSlot={
          <TwView className="gap-2">
            <Button
              size="lg"
              label={t('startTour')}
              onPress={() => close(true)}
            />
            <Button
              variant="ghost"
              label={t('notNow')}
              onPress={() => close(false)}
            />
          </TwView>
        }
      />
    </TwView>
  );
}
