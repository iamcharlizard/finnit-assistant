import * as React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { X } from 'lucide-react-native';

import { buildGuideView, isGuideKey, type GuideKey } from '@finnit/core/onboarding/guides';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';
import { GuidePage } from '@finnit/ui-native/components/onboarding/guide-page';
import { Pager } from '@finnit/ui-native/components/onboarding/pager';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { appHref } from '@/lib/nav/app-href';
import { GUIDE_ICONS } from '@/lib/onboarding/guide-icons';
import { useOnboarding } from '@/lib/onboarding/use-onboarding';

/** How long the sheet takes to close before the guide's flow opens. */
const DISMISS_DELAY = 450;

/**
 * One "Configura tu cuenta" guide (`/guide/<key>`): 2–4 short pages, then
 * the way into its flow ("Hacerlo ahora") and, for some, a second one.
 * Opening the flow, or closing the sheet on the last page, marks it seen.
 */
export function GuideScreen() {
  const params = useLocalSearchParams<{ key?: string }>();
  const key: GuideKey | null = isGuideKey(params.key) ? params.key : null;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useTranslations('onboarding.guides.common');
  const l = useLocalizer();
  const { ctx, markGuide } = useOnboarding();
  const view = React.useMemo(() => (key ? buildGuideView(key, ctx, l.t) : null), [key, ctx, l]);

  // Seen once the last page was reached and the sheet closes (any way).
  const atLast = React.useRef(false);
  const marked = React.useRef(false);
  const markSeen = React.useCallback(() => {
    if (!key || marked.current) return;
    marked.current = true;
    markGuide(key);
  }, [key, markGuide]);
  const markOnLeave = React.useRef(markSeen);
  React.useEffect(() => {
    markOnLeave.current = markSeen;
  }, [markSeen]);
  React.useEffect(
    () => () => {
      if (atLast.current) markOnLeave.current();
    },
    [],
  );

  React.useEffect(() => {
    if (!key) router.back();
  }, [key, router]);

  if (!view) return null;

  const open = (href: string) => {
    markSeen();
    router.back();
    setTimeout(() => router.navigate(appHref(href)), DISMISS_DELAY);
  };

  return (
    // Never flattened, and an empty first child: react-native-screens looks
    // for a form sheet's ScrollView along the first-child path (the pager
    // is one) and would force it to the screen's frame.
    <TwView collapsable={false} className="flex-1 bg-popover" style={{ paddingBottom: Math.max(16, insets.bottom) }}>
      <View collapsable={false} />
      <TwView className="flex-row items-center gap-2 px-5 pb-2 pt-6">
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={() => router.back()}
          className="-ml-2 size-11 items-center justify-center rounded-full active:bg-accent"
        >
          <Icon icon={X} size={22} />
        </TwPressable>
        <Text accessibilityRole="header" weight="bold" className="flex-1 text-lg">
          {view.title}
        </Text>
      </TwView>
      <Pager
        pages={view.pages}
        keyOf={(page) => page.id}
        onIndexChange={(index) => {
          atLast.current = index === view.pages.length - 1;
        }}
        stepLabel={(current, total) => t('pageOf', { current, total })}
        backLabel={t('back')}
        nextLabel={t('next')}
        renderPage={(page) => (
          <GuidePage
            icon={GUIDE_ICONS[view.icon].icon}
            tone={GUIDE_ICONS[view.icon].tone}
            circleClassName={GUIDE_ICONS[view.icon].circle}
            title={page.title}
            body={page.body}
          />
        )}
        lastSlot={
          <TwView className="gap-2">
            <Button size="lg" label={view.primary.label} onPress={() => open(view.primary.href)} />
            {view.secondary ? (
              <Button variant="outline" label={view.secondary.label} onPress={() => open(view.secondary!.href)} />
            ) : (
              <Button
                variant="ghost"
                label={t('close')}
                onPress={() => {
                  markSeen();
                  router.back();
                }}
              />
            )}
          </TwView>
        }
      />
    </TwView>
  );
}
