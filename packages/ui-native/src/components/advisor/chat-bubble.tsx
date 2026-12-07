import type * as React from 'react';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Text } from '../ui/text';

interface ChatBubbleProps {
  role: 'user' | 'assistant';
  /** The answer is still being written (or the message is on its way). */
  pending?: boolean;
  /** Plain text is wrapped in the app's Text; anything else renders as is. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * One message of a chat (@finnit/ui's ChatBubble): the user's on the right
 * in the brand tint, the assistant's full width on the surface (its blocks
 * need the room).
 */
function ChatBubble({ role, pending = false, children, className }: ChatBubbleProps) {
  const user = role === 'user';
  return (
    <TwView
      accessibilityState={{ busy: pending }}
      className={cn(
        user
          ? 'max-w-[85%] self-end rounded-2xl rounded-br-md border border-brand-20 bg-brand-10 px-4 py-2.5'
          : 'self-stretch rounded-2xl rounded-bl-md border border-outline bg-surface px-4 py-3',
        pending && 'opacity-80',
        className,
      )}
    >
      {typeof children === 'string' ? (
        <Text className="text-sm" style={{ lineHeight: 20 }}>
          {children}
        </Text>
      ) : (
        children
      )}
    </TwView>
  );
}

export { ChatBubble, type ChatBubbleProps };
