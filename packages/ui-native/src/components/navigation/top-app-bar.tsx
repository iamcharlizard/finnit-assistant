import type * as React from 'react';
import { Bell } from 'lucide-react-native';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { GlassSurface } from '../ui/glass-surface';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';

interface TopAppBarProps {
  /** Empty: no title (only the buttons, e.g. Inicio). */
  title: string;
  /** Under the bar (on phones the web puts it there too). */
  subtitle?: React.ReactNode;
  /** Page actions, under the bar. */
  actions?: React.ReactNode;
  /** Right after the title, e.g. the screen's help icon. */
  titleAccessory?: React.ReactNode;
  /** Before the title, e.g. a back button. */
  leading?: React.ReactNode;
  /** Icon buttons before the bell. */
  tools?: React.ReactNode;
  notificationCount?: number;
  onNotificationsPress?: () => void;
  notificationsLabel?: (count: number) => string;
  /** Where the bell goes: before the title (Inicio, which has none) or before the avatar. */
  notificationsPlacement?: 'start' | 'end';
  /** The avatar button (opens the profile menu). */
  profile?: React.ReactNode;
}

const defaultNotificationsLabel = (count: number) =>
  count > 0 ? `Notifications, ${count} new` : 'Notifications';

/**
 * @finnit/ui's TopAppBar: a floating glass pill with the screen's title,
 * the notifications bell (with its count; only when `onNotificationsPress`)
 * and the profile avatar.
 */
function TopAppBar({
  title,
  subtitle,
  actions,
  leading,
  titleAccessory,
  tools,
  notificationCount = 0,
  onNotificationsPress,
  notificationsLabel = defaultNotificationsLabel,
  notificationsPlacement = 'end',
  profile,
}: TopAppBarProps) {
  const bell = onNotificationsPress ? (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={notificationsLabel(notificationCount)}
      onPress={onNotificationsPress}
      className="size-11 items-center justify-center rounded-full bg-track active:bg-accent"
    >
      <Icon icon={Bell} size={22} color="--on-surface-variant" />
      {notificationCount > 0 ? (
        <TwView className="absolute -right-0.5 -top-0.5 size-4 items-center justify-center rounded-full bg-[#ba1a1a]">
          <Text weight="bold" className="text-[9px] text-white">
            {notificationCount > 9 ? '9+' : String(notificationCount)}
          </Text>
        </TwView>
      ) : null}
    </TwPressable>
  ) : null;
  return (
    <TwView className="gap-3">
      <GlassSurface
        radius={32}
        className={cn(
          '-mx-1 min-h-16 flex-row items-center justify-between gap-3 py-2.5 pr-2.5',
          // A bell at the start sits as far from the edge as the avatar at the end.
          bell && notificationsPlacement === 'start' ? 'pl-2.5' : 'pl-5',
        )}
      >
        <TwView className="min-w-0 flex-1 flex-row items-center gap-2">
          {leading}
          {notificationsPlacement === 'start' ? bell : null}
          {title ? (
            <Text
              accessibilityRole="header"
              weight="bold"
              numberOfLines={1}
              className={titleAccessory ? 'min-w-0 shrink text-title-lg text-brand-ink' : 'min-w-0 flex-1 text-title-lg text-brand-ink'}
            >
              {title}
            </Text>
          ) : null}
          {titleAccessory}
        </TwView>
        <TwView className="shrink-0 flex-row items-center gap-3">
          {tools}
          {notificationsPlacement === 'end' ? bell : null}
          {profile}
        </TwView>
      </GlassSurface>
      {subtitle ? (
        typeof subtitle === 'string' ? (
          <Text className="px-1 text-sm text-on-surface-variant">{subtitle}</Text>
        ) : (
          subtitle
        )
      ) : null}
      {actions ? <TwView className="flex-row flex-wrap items-center gap-3">{actions}</TwView> : null}
    </TwView>
  );
}

export { TopAppBar, type TopAppBarProps };
