'use client';

import * as React from 'react';

import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import { progressLabel } from '@finnit/core/advisor/tool-labels';
import {
  findQuestion,
  isBusy,
  type AdvisorThread,
} from '@finnit/core/advisor/turn-state';
import { userMessageText } from '@finnit/core/advisor/view';

import type { BlockHandlers } from '../blocks/block-view';
import { Message } from './message';

/**
 * The conversation, oldest first. Keeps the newest message in view while
 * it grows, unless the reader scrolled up to read something earlier.
 */
export function MessageList({
  thread,
  format,
  handlers,
}: {
  thread: AdvisorThread;
  format: AdvisorFormatContext;
  handlers: BlockHandlers;
}) {
  const endRef = React.useRef<HTMLDivElement>(null);
  const follow = React.useRef(true);
  const busy = isBusy(thread);
  const progress = progressLabel(thread, format.localizer);
  const last = thread.messages[thread.messages.length - 1];

  // Following stops when the end leaves the screen and resumes when it's back.
  React.useEffect(() => {
    const end = endRef.current;
    if (!end) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        follow.current = entry?.isIntersecting ?? true;
      },
      { rootMargin: '0px 0px 160px 0px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (follow.current) endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread.messages.length, last?.text, last?.blocks.length, progress]);

  // Sending always brings the new message into view.
  React.useEffect(() => {
    if (thread.status === 'sending') {
      follow.current = true;
      endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [thread.status]);

  return (
    <div
      role="log"
      aria-live="polite"
      aria-busy={busy}
      className="flex flex-col gap-4"
    >
      {thread.messages.map((message) => {
        const active = message.id === thread.activeMessageId;
        return (
          <Message
            key={message.id}
            message={message}
            userText={
              message.role === 'user'
                ? userMessageText(
                    message,
                    message.answer
                      ? findQuestion(thread, message.answer.questionId)
                      : null,
                    format,
                  )
                : ''
            }
            facts={thread.facts}
            format={format}
            streaming={active && busy}
            progress={active ? progress : null}
            handlers={{ ...handlers, busy }}
          />
        );
      })}
      {thread.status === 'sending' && progress ? (
        <Message
          key="pending"
          message={{
            id: 'pending',
            role: 'assistant',
            text: '',
            answer: null,
            blocks: [],
            status: 'pending',
            optimistic: true,
            createdAt: null,
          }}
          userText=""
          facts={thread.facts}
          format={format}
          streaming
          progress={progress}
          handlers={handlers}
        />
      ) : null}
      <div ref={endRef} aria-hidden className="h-px" />
    </div>
  );
}
