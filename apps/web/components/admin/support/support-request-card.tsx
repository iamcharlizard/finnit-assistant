'use client';

import { useTranslations } from 'next-intl';

import { GlassCard } from '@finnit/ui/components/ui/glass-card';

import {
  messagePreview,
  receivedAt,
  type SupportRequestNode,
} from '@/lib/admin/support';
import { SupportStatusBadge } from './support-status-badge';

/** Narrow content: one card per request; tapping it opens the detail. */
export function SupportRequestCard({
  request,
  onOpen,
}: {
  request: SupportRequestNode;
  onOpen: (request: SupportRequestNode) => void;
}) {
  const t = useTranslations();
  return (
    <button
      type="button"
      onClick={() => onOpen(request)}
      aria-label={t('admin.support.openFrom', { name: request.name })}
      className="rounded-card text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <GlassCard className="flex flex-col gap-2 rounded-card p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-on-background">
              {request.name}
            </p>
            <p className="truncate text-[13px] text-on-surface-variant">
              {request.email}
            </p>
          </div>
          <SupportStatusBadge status={request.status} />
        </div>
        <p className="text-[13px] font-medium text-on-background">
          {t(`support.topics.${request.topic}`)}
        </p>
        <p className="line-clamp-2 text-[13px] text-on-surface-variant">
          {messagePreview(request.message, 140)}
        </p>
        <p className="text-[12px] text-on-surface-variant tabular-nums">
          {receivedAt(request.createdAt)}
        </p>
      </GlassCard>
    </button>
  );
}
