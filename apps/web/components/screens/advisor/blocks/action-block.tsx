'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { TONE_SOFT } from '@finnit/ui/components/advisor/tone';
import { Button } from '@finnit/ui/components/ui/button';
import { toast } from '@finnit/ui/components/ui/toaster';
import { cn } from '@finnit/ui/lib/utils';

import { gql, requestErrorMessage } from '@/lib/graphql/client';
import {
  confirmAdvisorAction,
  rejectAdvisorAction,
} from '@finnit/core/advisor/api';
import type { AdvisorBlock } from '@finnit/core/advisor/blocks';
import type { ActionView } from '@finnit/core/advisor/view';

/**
 * A change the advisor proposes. Nothing happens until "Confirmar"; the
 * server checks it again (ownership, expiry, the row didn't change since)
 * and answers with the updated card, which replaces this one.
 */
export function ActionBlock({
  view,
  onBlockChange,
}: {
  view: ActionView;
  onBlockChange?: (block: AdvisorBlock) => void;
}) {
  const t = useTranslations('advisor.actions');
  const tr = useTranslations();
  const [pending, setPending] = React.useState<'confirm' | 'reject' | null>(
    null,
  );

  async function decide(kind: 'confirm' | 'reject') {
    if (pending) return;
    setPending(kind);
    try {
      const run = kind === 'confirm' ? confirmAdvisorAction : rejectAdvisorAction;
      const result = await run(gql, view.actionId);
      onBlockChange?.(result.block);
    } catch (error) {
      toast.error(requestErrorMessage(error, tr));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm font-bold text-on-background">{view.summary}</p>
        {view.statusLabel ? (
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
              TONE_SOFT[view.tone],
            )}
          >
            {view.statusLabel}
          </span>
        ) : null}
      </div>
      {view.details.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
          {view.details.map((d, i) => (
            <React.Fragment key={`${d.label}-${i}`}>
              <dt className="text-on-surface-variant">{d.label}</dt>
              <dd className="text-right text-on-background tabular-nums">
                {d.value}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      ) : null}
      {view.failure ? (
        <p role="alert" className="text-xs text-expense">
          {view.failure}
        </p>
      ) : null}
      {view.canDecide ? (
        <>
          <p className="text-[11px] text-on-surface-variant">
            {t('proposedHint')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={pending !== null}
              onClick={() => void decide('confirm')}
            >
              {pending === 'confirm' ? (
                <Loader2 aria-hidden className="animate-spin" />
              ) : null}
              {pending === 'confirm' ? t('confirming') : view.confirmLabel}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending !== null}
              onClick={() => void decide('reject')}
            >
              {pending === 'reject' ? t('rejecting') : view.rejectLabel}
            </Button>
          </div>
        </>
      ) : null}
      {view.status === 'confirmed' && view.href ? (
        <Link
          href={view.href}
          className="text-sm font-medium text-income hover:underline"
        >
          {view.hrefLabel}
        </Link>
      ) : null}
    </div>
  );
}
