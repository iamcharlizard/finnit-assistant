import { useRouter, type Href } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Settings } from 'lucide-react-native';

import { NAV_SECTIONS, SETTINGS_HREF } from '@finnit/core/nav/sections';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { NAV_ITEM_ICONS } from '@/lib/nav/icons';
import { useNav } from '@/lib/nav/use-nav';

/** "Más": every section that isn't in the bottom bar, then Settings. */
export default function MoreSheet() {
  const t = useTranslations('nav');
  const router = useRouter();
  const { rest, activeHref } = useNav();

  const go = (href: string) => {
    router.back();
    router.navigate(href as Href);
  };

  return (
    // iOS 26 floats this sheet above the home indicator, so its bottom inset
    // would only add empty space and lift the whole sheet.
    <TwView className="bg-popover px-8 pb-1 pt-9">
      <Text weight="bold" className="text-lg text-on-background">
        {t('moreTitle')}
      </Text>
      {/* Dividers run edge to edge, past the sheet's padding. */}
      <TwView className="-mx-8 mb-2 mt-4 border-t border-outline-60" />
      {rest.map(({ entry, section }) => {
        const active = entry.href === activeHref;
        // A section with a single screen is named after the section (Análisis);
        // otherwise the screen's own name, even when the others are hidden
        // on mobile (Planeación only shows Deudas for now).
        const single = NAV_SECTIONS.find((s) => s.key === section.key)?.items.length === 1;
        const label = single ? t(`sections.${section.key}`) : t(`items.${entry.key}`);
        return (
          <TwPressable
            key={entry.href}
            accessibilityRole="link"
            accessibilityState={{ selected: active }}
            onPress={() => go(entry.href)}
            className={cn(
              'min-h-12 flex-row items-center gap-3 rounded-chip px-3 active:scale-[0.98]',
              active && 'bg-primary-15',
            )}
          >
            <Icon icon={NAV_ITEM_ICONS[entry.key]} color={active ? '--brand-ink' : '--on-surface-variant'} />
            <Text weight="medium" className={cn('text-base', active ? 'text-on-background' : 'text-on-surface-variant')}>
              {label}
            </Text>
          </TwPressable>
        );
      })}
      <TwView className="-mx-8 mt-2 border-t border-outline-60 px-8 pt-2">
        <TwPressable
          accessibilityRole="link"
          onPress={() => go(SETTINGS_HREF)}
          className="min-h-12 flex-row items-center gap-3 rounded-chip px-3 active:scale-[0.98]"
        >
          <Icon icon={Settings} color="--on-surface-variant" />
          <Text weight="medium" className="text-base text-on-surface-variant">
            {t('settings')}
          </Text>
        </TwPressable>
      </TwView>
    </TwView>
  );
}
