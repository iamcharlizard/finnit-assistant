'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Maximize2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import {
  blockView,
  type BlockVariant,
  type BlockView as BlockViewModel,
} from '@finnit/core/advisor/view';

import { ActionBlock } from './action-block';
import { ChartBlock } from './chart-block';
import { ComparisonBlock } from './comparison-block';
import { HealthBlock } from './health-block';
import { KpisBlock } from './kpis-block';
import { QuestionBlock } from './question-block';
import { TableBlock } from './table-block';

export interface BlockHandlers {
  /** Opens the block full screen. */
  onExpand?: (block: AdvisorBlock) => void;
  /** A question was answered (sends `{ answer }`). */
  onAnswer?: (questionId: string, optionIds: string[]) => void;
  /** An action card changed (confirmed, rejected). */
  onBlockChange?: (block: AdvisorBlock) => void;
  /** A turn is running: questions can't be answered meanwhile. */
  busy?: boolean;
}

/** One advisor block inside the chat (`inline`) or full screen (`full`). */
export function BlockView({
  block,
  format,
  variant = 'inline',
  ...handlers
}: BlockHandlers & {
  block: AdvisorBlock;
  format: AdvisorFormatContext;
  variant?: BlockVariant;
}) {
  const view = React.useMemo(
    () => blockView(block, { ...format, variant }),
    [block, format, variant],
  );
  const full = variant === 'full';
  const expand =
    !full && view.expandable && handlers.onExpand
      ? () => handlers.onExpand!(block)
      : undefined;

  return (
    <BlockFrame view={view} onExpand={expand} full={full}>
      <BlockBody {...handlers} view={view} full={full} onExpand={expand} />
    </BlockFrame>
  );
}

function BlockBody({
  view,
  full,
  onExpand,
  onAnswer,
  onBlockChange,
  busy,
}: Omit<BlockHandlers, 'onExpand'> & {
  view: BlockViewModel;
  full: boolean;
  onExpand?: () => void;
}) {
  switch (view.kind) {
    case 'kpis':
      return <KpisBlock view={view} />;
    case 'table':
      return <TableBlock view={view} full={full} onSeeAll={onExpand} />;
    case 'bars':
    case 'line':
    case 'donut':
      return <ChartBlock view={view} full={full} />;
    case 'health':
      return <HealthBlock view={view} full={full} />;
    case 'comparison':
      return <ComparisonBlock view={view} />;
    case 'question':
      return (
        <QuestionBlock view={view} busy={busy ?? false} onAnswer={onAnswer} />
      );
    case 'action':
      return <ActionBlock view={view} onBlockChange={onBlockChange} />;
  }
}

/** Title, note and the full-screen button around a block. */
function BlockFrame({
  view,
  onExpand,
  full,
  children,
}: {
  view: BlockViewModel;
  onExpand?: () => void;
  full: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations('advisor.blocks');
  // The donut and the health chart draw their own title; full screen has
  // the dialog's.
  const ownTitle = view.kind === 'donut' || view.kind === 'health';
  const title = full || ownTitle ? null : view.title;
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-2',
        !full &&
          view.kind !== 'donut' &&
          view.kind !== 'health' &&
          'rounded-card border border-outline bg-background/40 p-3',
      )}
    >
      {title || onExpand ? (
        <div className="flex items-start justify-between gap-2">
          {title ? (
            <h3 className="pt-1 text-sm font-bold text-on-background">
              {title}
            </h3>
          ) : (
            <span />
          )}
          {onExpand ? (
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={onExpand}
              aria-label={
                view.title ? `${t('expand')}: ${view.title}` : t('expand')
              }
              title={t('expand')}
            >
              <Maximize2 aria-hidden />
            </Button>
          ) : null}
        </div>
      ) : null}
      {view.simulated ? (
        <span className="self-start rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-medium text-brand-ink">
          {view.simulated}
        </span>
      ) : null}
      {children}
      {view.note && view.kind !== 'health' ? (
        <p className="text-[11px] leading-4 text-on-surface-variant">
          {view.note}
        </p>
      ) : null}
    </section>
  );
}
