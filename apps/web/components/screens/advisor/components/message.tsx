'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { AlertCircle, Loader2 } from 'lucide-react';

import { ChatBubble } from '@finnit/ui/components/advisor/chat-bubble';
import { cn } from '@finnit/ui/lib/utils';

import type { AdvisorFacts } from '@finnit/core/advisor/blocks';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import {
  parseRichText,
  type RichInline,
  type RichLeaf,
} from '@finnit/core/advisor/rich-text';
import type { AdvisorThreadMessage } from '@finnit/core/advisor/turn-state';

import { BlockView, type BlockHandlers } from '../blocks/block-view';

/**
 * One message. The user's is plain text (or the answer they picked); the
 * assistant's is core's rich text: paragraphs, lists, bold, figures and the
 * blocks where the text places them. Text nodes are always rendered as
 * text, never as markup.
 */
export function Message({
  message,
  userText,
  facts,
  format,
  streaming,
  progress,
  handlers,
}: {
  message: AdvisorThreadMessage;
  /** The user's bubble text (answers show the chosen option). */
  userText: string;
  facts: AdvisorFacts;
  format: AdvisorFormatContext;
  /** This is the answer being written now. */
  streaming: boolean;
  /** "Revisando tus deudas…" while it has nothing to show yet. */
  progress: string | null;
  handlers: BlockHandlers;
}) {
  const t = useTranslations('advisor');
  const nodes = React.useMemo(
    () =>
      message.role === 'assistant'
        ? parseRichText(message.text, {
            facts,
            blocks: message.blocks,
            format,
            streaming,
          })
        : [],
    [message, facts, format, streaming],
  );

  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        <ChatBubble role="user" pending={message.optimistic}>
          {userText}
        </ChatBubble>
        {message.status === 'error' ? (
          <span className="flex items-center gap-1 text-[11px] text-expense">
            <AlertCircle aria-hidden className="size-3" />
            {t('failed')}
          </span>
        ) : null}
      </div>
    );
  }

  const empty = nodes.length === 0;
  return (
    <ChatBubble role="assistant" pending={streaming}>
      <div className="flex flex-col gap-3">
        {nodes.map((node, i) => {
          if (node.type === 'paragraph') {
            return (
              <p key={i} className="whitespace-pre-wrap">
                <Inline nodes={node.children} />
              </p>
            );
          }
          if (node.type === 'list') {
            return (
              <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
                {node.items.map((item, j) => (
                  <li key={j}>
                    <Inline nodes={item} />
                  </li>
                ))}
              </ul>
            );
          }
          return (
            <BlockView
              key={node.id}
              block={node.block}
              format={format}
              {...handlers}
            />
          );
        })}
        {progress && (streaming || empty) ? (
          <p
            role="status"
            className="flex items-center gap-2 text-xs text-on-surface-variant"
          >
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            {progress}
          </p>
        ) : null}
        {message.status === 'pending' && !streaming && !progress ? (
          <p className="text-xs text-on-surface-variant">{t('stillWriting')}</p>
        ) : null}
        {message.status === 'cancelled' ? (
          <p className="text-xs text-on-surface-variant">{t('stopped')}</p>
        ) : null}
        {message.status === 'error' ? (
          <p className="text-xs text-expense">{t('failed')}</p>
        ) : null}
      </div>
    </ChatBubble>
  );
}

function Inline({ nodes }: { nodes: RichInline[] }) {
  return nodes.map((node, i) =>
    node.type === 'bold' ? (
      <strong key={i} className="font-bold">
        <Leaves nodes={node.children} />
      </strong>
    ) : (
      <Leaf key={i} node={node} />
    ),
  );
}

function Leaves({ nodes }: { nodes: RichLeaf[] }) {
  return nodes.map((node, i) => <Leaf key={i} node={node} />);
}

function Leaf({ node }: { node: RichLeaf }) {
  if (node.type === 'text') return node.text;
  return (
    <span
      className={cn(
        'font-semibold whitespace-nowrap tabular-nums',
        node.missing ? 'text-on-surface-variant' : 'text-on-background',
      )}
    >
      {node.text}
    </span>
  );
}
