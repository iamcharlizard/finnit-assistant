'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { MessagesSquare, PauseCircle, Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@finnit/ui/components/ui/sheet';

import { PageHeader } from '@/components/page-header';
import { useLocalizer } from '@/lib/i18n/client';
import type { AdvisorPageData } from '@/lib/advisor/load';
import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import { advisorGate } from '@finnit/core/advisor/consent';
import type { AdvisorStatus } from '@finnit/core/advisor/request';
import {
  advisorErrorText,
  canRetry,
  quotaExhausted,
  quotaHint,
} from '@finnit/core/advisor/errors';
import { isBusy } from '@finnit/core/advisor/turn-state';

import { BlockFullscreenDialog } from './blocks/block-fullscreen-dialog';
import { Composer, type ComposerHandle } from './components/composer';
import { ConsentScreen } from './components/consent-screen';
import { ConversationList } from './components/conversation-list';
import { Disclaimer } from './components/disclaimer';
import { MessageList } from './components/message-list';
import { SuggestedPrompts } from './components/suggested-prompts';
import { useAdvisorFormat } from '@/components/advisor/use-advisor-format';
import { useAdvisorThread } from './components/use-advisor-thread';
import { useOnline } from './components/use-online';

/**
 * The AI advisor: the conversation list (a column from @3xl, a sheet
 * below) and the chat, after the one-time consent. Numbers come from
 * Finnit's tools; the model only explains them.
 */
export function AdvisorScreen({ data }: { data: AdvisorPageData }) {
  const t = useTranslations('advisor');
  const localizer = useLocalizer();
  const format = useAdvisorFormat();
  const online = useOnline();
  const [accepted, setAccepted] = React.useState<AdvisorStatus | null>(null);
  // After "Aceptar", the server's answer wins once it knows (a refresh brings
  // a newer one: the AI switched on, messages spent).
  const status = data.status.consented
    ? data.status
    : (accepted ?? data.status);
  const chat = useAdvisorThread(data);
  const { thread } = chat;
  const [listOpen, setListOpen] = React.useState(false);
  const [expanded, setExpanded] = React.useState<AdvisorBlock | null>(null);
  const composerRef = React.useRef<ComposerHandle>(null);
  const gate = advisorGate(status);
  const busy = isBusy(thread);

  if (gate !== 'ready') {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        {gate === 'consent' ? (
          <ConsentScreen onAccepted={setAccepted} />
        ) : (
          <GateMessage
            title={
              gate === 'disabled'
                ? t('gate.disabledTitle')
                : t('gate.aiUnavailableTitle')
            }
            body={
              gate === 'disabled'
                ? t('gate.disabledBody')
                : t('gate.aiUnavailableBody')
            }
          />
        )}
      </div>
    );
  }

  const exhausted = quotaExhausted(thread.quota);
  const disabledReason = !online
    ? t('errors.offline')
    : exhausted
      ? advisorErrorText(exhausted, localizer)
      : null;
  const showError =
    thread.status === 'error' &&
    thread.error &&
    !(thread.error.code === 'quota_exceeded' && exhausted);

  const list = (
    <ConversationList
      page={chat.conversations}
      activeId={thread.conversationId}
      opening={chat.opening}
      onOpen={(id) => {
        setListOpen(false);
        void chat.openConversation(id);
      }}
      onNew={() => {
        setListOpen(false);
        chat.newConversation();
      }}
      onLoadMore={() => void chat.loadMoreConversations()}
      onChanged={chat.onConversationsChanged}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} subtitle={thread.title ?? t('subtitle')} />
      <div className="flex gap-6">
        <aside className="hidden w-64 shrink-0 @3xl:block">
          <div className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto pb-4">
            {list}
          </div>
        </aside>

        <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-center justify-between gap-2 @3xl:hidden">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setListOpen(true)}
            >
              <MessagesSquare aria-hidden />
              {t('conversations.title')}
            </Button>
            <Button variant="ghost" size="sm" onClick={chat.newConversation}>
              <Plus aria-hidden />
              {t('newConversation')}
            </Button>
          </div>

          {thread.messages.length === 0 ? (
            <SuggestedPrompts
              disabled={busy || disabledReason !== null}
              onPick={(s) =>
                s.prefill
                  ? composerRef.current?.fill(s.text)
                  : void chat.send({ text: s.text })
              }
            />
          ) : (
            <MessageList
              thread={thread}
              format={format}
              handlers={{
                onExpand: setExpanded,
                onAnswer: (questionId, optionIds) =>
                  void chat.send({ answer: { questionId, optionIds } }),
                onBlockChange: chat.updateBlock,
              }}
            />
          )}

          {showError && thread.error ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-expense/30 bg-expense/10 px-3 py-2 text-sm text-expense"
            >
              <span>{advisorErrorText(thread.error, localizer)}</span>
              <span className="flex gap-1">
                {canRetry(thread.error) ? (
                  <Button size="sm" variant="outline" onClick={chat.retry}>
                    {t('retry')}
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={chat.dismissError}>
                  {t('blocks.close')}
                </Button>
              </span>
            </div>
          ) : null}

          <div className="sticky bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] z-10 mt-auto flex flex-col gap-1.5 lg:bottom-4">
            <Composer
              ref={composerRef}
              busy={busy}
              disabledReason={disabledReason}
              hint={quotaHint(thread.quota, localizer)}
              onSend={(text) => void chat.send({ text })}
              onStop={chat.stop}
            />
            <Disclaimer />
          </div>
        </div>
      </div>

      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent
          side="left"
          closeLabel={t('blocks.close')}
          className="p-4 pt-14"
        >
          <SheetTitle className="sr-only">
            {t('conversations.title')}
          </SheetTitle>
          <div className="overflow-y-auto">{list}</div>
        </SheetContent>
      </Sheet>

      {expanded ? (
        <BlockFullscreenDialog
          block={expanded}
          format={format}
          onClose={() => setExpanded(null)}
        />
      ) : null}
    </div>
  );
}

function GateMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <PauseCircle aria-hidden className="size-10 text-on-surface-variant" />
      <h2 className="text-lg font-bold text-on-background">{title}</h2>
      <p className="text-sm text-on-surface-variant">{body}</p>
    </div>
  );
}
