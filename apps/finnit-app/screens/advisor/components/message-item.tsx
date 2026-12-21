import * as React from 'react';
import { ActivityIndicator } from 'react-native';
import { useTranslations } from 'use-intl';

import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import { parseRichText } from '@finnit/core/advisor/rich-text';
import { findQuestion, type AdvisorThread, type AdvisorThreadMessage } from '@finnit/core/advisor/turn-state';
import { userMessageText } from '@finnit/core/advisor/view';
import { ChatBubble } from '@finnit/ui-native/components/advisor/chat-bubble';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';
import { useToken } from '@finnit/ui-native/theme/theme-root';

import { RichText } from './rich-text';

/** "Revisando tus deudas…" with a small spinner, while the answer is on its way. */
export function ProgressLine({ label }: { label: string }) {
  const color = useToken('--on-surface-variant');
  return (
    <TwView accessibilityLiveRegion="polite" className="flex-row items-center gap-2">
      <ActivityIndicator size="small" color={color} />
      <Text className="text-base text-on-surface-variant">{label}</Text>
    </TwView>
  );
}

/** One message: the user's bubble, or the assistant's answer with its blocks. */
export const MessageItem = React.memo(function MessageItem({
  message,
  thread,
  format,
  progress,
}: {
  message: AdvisorThreadMessage;
  thread: AdvisorThread;
  format: AdvisorFormatContext;
  /** The progress text, for the answer being written. */
  progress: string | null;
}) {
  const t = useTranslations('advisor');
  if (message.role === 'user') {
    const question = message.answer ? findQuestion(thread, message.answer.questionId) : null;
    return (
      <TwView className="gap-1">
        <ChatBubble role="user" pending={message.optimistic && message.status === 'pending'}>
          <Text className="text-base" style={{ lineHeight: 23 }}>
            {userMessageText(message, question, format)}
          </Text>
        </ChatBubble>
        {message.status === 'error' ? <Text className="self-end text-[13px] text-expense">{t('failed')}</Text> : null}
      </TwView>
    );
  }

  const active = message.id === thread.activeMessageId;
  const nodes = parseRichText(message.text, {
    facts: thread.facts,
    blocks: message.blocks,
    format,
    streaming: active,
  });
  const note =
    message.status === 'cancelled'
      ? t('stopped')
      : message.status === 'error'
        ? t('failed')
        : message.status === 'pending' && !active
          ? t('stillWriting')
          : null;

  return (
    <ChatBubble role="assistant" pending={active}>
      <TwView className="gap-2.5">
        {nodes.length > 0 ? <RichText nodes={nodes} format={format} /> : null}
        {active && progress ? <ProgressLine label={progress} /> : null}
        {note ? <Text className="text-sm text-on-surface-variant">{note}</Text> : null}
      </TwView>
    </ChatBubble>
  );
});
