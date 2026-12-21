import * as React from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import { useTranslations } from 'use-intl';

import { advisorErrorText, canRetry } from '@finnit/core/advisor/errors';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import type { AdvisorSuggestionView } from '@finnit/core/advisor/suggestions';
import { progressLabel } from '@finnit/core/advisor/tool-labels';
import type { AdvisorThread } from '@finnit/core/advisor/turn-state';
import { ChatBubble } from '@finnit/ui-native/components/advisor/chat-bubble';
import { TwScrollView, TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { MessageItem, ProgressLine } from './message-item';
import { Suggestions } from './suggestions';

/** Within this distance of the end, new text keeps the list at the end. */
const STICK_DISTANCE = 120;

/**
 * The conversation, oldest first, kept scrolled to the newest text while
 * it arrives (unless the user scrolled up to read). An empty chat shows
 * the starter questions; a failed send shows why, with "Reintentar".
 */
export function MessageList({
  thread,
  format,
  onSuggestion,
  onRetry,
  onDismissError,
  disabled,
}: {
  thread: AdvisorThread;
  format: AdvisorFormatContext;
  onSuggestion: (s: AdvisorSuggestionView) => void;
  onRetry: () => void;
  onDismissError: () => void;
  disabled: boolean;
}) {
  const t = useTranslations('advisor');
  const scroll = React.useRef<ScrollViewInstance>(null);
  const atEnd = React.useRef(true);
  const progress = progressLabel(thread, format.localizer);
  const waiting = thread.status === 'sending' && !thread.activeMessageId;
  const error = thread.error;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    atEnd.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - STICK_DISTANCE;
  };

  return (
    <TwScrollView
      ref={scroll}
      className="flex-1"
      contentContainerClassName="gap-3 px-4 py-3"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      onScroll={onScroll}
      scrollEventThrottle={64}
      onContentSizeChange={() => {
        if (atEnd.current) scroll.current?.scrollToEnd({ animated: true });
      }}
    >
      {thread.messages.length === 0 ? <Suggestions onPick={onSuggestion} disabled={disabled} /> : null}
      {thread.messages.map((message) => (
        <MessageItem
          key={message.id}
          message={message}
          thread={thread}
          format={format}
          progress={message.id === thread.activeMessageId ? progress : null}
        />
      ))}
      {waiting && progress ? (
        <ChatBubble role="assistant" pending>
          <ProgressLine label={progress} />
        </ChatBubble>
      ) : null}
      {error ? (
        <TwView accessibilityLiveRegion="assertive" className="gap-2 rounded-input bg-expense-10 p-3">
          <Text className="text-base">{advisorErrorText(error, format.localizer)}</Text>
          {canRetry(error) ? (
            <TwView className="flex-row gap-2">
              <Button size="sm" variant="outline" label={t('retry')} onPress={onRetry} />
              <Button size="sm" variant="ghost" label={t('conversations.cancel')} onPress={onDismissError} />
            </TwView>
          ) : null}
        </TwView>
      ) : null}
    </TwScrollView>
  );
}
