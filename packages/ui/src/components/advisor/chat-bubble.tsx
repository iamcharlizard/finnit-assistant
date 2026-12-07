import * as React from 'react';

import { cn } from '../../lib/utils';

interface ChatBubbleProps {
  role: 'user' | 'assistant';
  /** The message is still on its way (sending, or the answer being written). */
  pending?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * One chat message. The user's go to the right in the brand color; the
 * assistant's take the column's width on the surface (they hold tables and
 * charts).
 */
function ChatBubble({ role, pending, children, className }: ChatBubbleProps) {
  const user = role === 'user';
  return (
    <div
      data-role={role}
      aria-busy={pending || undefined}
      className={cn('flex w-full', user ? 'justify-end' : 'justify-start')}
    >
      <div
        className={cn(
          'min-w-0 text-sm leading-6 break-words',
          user
            ? 'max-w-[85%] rounded-[20px] rounded-br-md bg-primary px-4 py-2.5 whitespace-pre-wrap text-primary-foreground'
            : 'w-full rounded-[20px] rounded-tl-md border border-outline bg-surface px-4 py-3 text-on-background',
          pending && 'opacity-80',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export { ChatBubble, type ChatBubbleProps };
