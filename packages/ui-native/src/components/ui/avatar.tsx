import { Image } from 'react-native';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Text } from './text';

interface AvatarProps {
  /** Photo URL (with its own auth headers when it needs them). */
  source?: { uri: string; headers?: Record<string, string> } | null;
  /** Shown when there's no photo: the first letters of the name. */
  name: string;
  size?: number;
  className?: string;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

function Avatar({ source, name, size = 40, className }: AvatarProps) {
  const fontSize = Math.round(size * 0.38);
  return (
    <TwView
      accessibilityLabel={name}
      className={cn('items-center justify-center overflow-hidden rounded-full bg-accent-neon-15', className)}
      style={{ width: size, height: size }}
    >
      {source ? (
        <Image source={source} style={{ width: size, height: size }} />
      ) : (
        // Text's default line height is the body's (24): a bigger font needs its own or it's cut.
        <Text weight="bold" className="text-violet-ink" style={{ fontSize, lineHeight: Math.round(fontSize * 1.25) }}>
          {initials(name)}
        </Text>
      )}
    </TwView>
  );
}

export { Avatar, type AvatarProps };
