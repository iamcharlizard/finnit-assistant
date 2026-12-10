import type { LucideIcon } from 'lucide-react-native';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';

interface GuidePageProps {
  icon: LucideIcon;
  title: string;
  body: string;
  /** The icon's color token (default the brand's ink). */
  tone?: `--${string}`;
  /** The circle behind the icon, a tint class (e.g. `bg-income-10`). */
  circleClassName?: string;
  /** `lg`: the welcome slides' big icon and title. */
  size?: 'default' | 'lg';
  className?: string;
}

/** One page of a guide or a welcome slide: an icon in a tinted circle, a title and a paragraph. */
function GuidePage({
  icon,
  title,
  body,
  tone = '--brand-ink',
  circleClassName = 'bg-brand-ink-10',
  size = 'default',
  className,
}: GuidePageProps) {
  const large = size === 'lg';
  return (
    <TwView className={cn('flex-1 items-center justify-center gap-8 px-8', className)}>
      <TwView
        className={cn(
          'items-center justify-center rounded-full',
          large ? 'size-32' : 'size-24',
          circleClassName,
        )}
      >
        <Icon icon={icon} size={large ? 60 : 44} color={tone} />
      </TwView>
      <TwView className="gap-3">
        <Text
          accessibilityRole="header"
          weight="bold"
          className={cn('text-center', large ? 'text-[28px]' : 'text-[22px]')}
          style={{ lineHeight: large ? 36 : 30 }}
        >
          {title}
        </Text>
        <Text
          className="text-center text-base text-on-surface-variant"
          style={{ lineHeight: 24 }}
        >
          {body}
        </Text>
      </TwView>
    </TwView>
  );
}

export { GuidePage, type GuidePageProps };
