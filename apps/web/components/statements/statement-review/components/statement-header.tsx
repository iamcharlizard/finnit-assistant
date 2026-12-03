'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowLeft, CircleCheck, Download, Trash2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import type { toStatementDetailView } from '@finnit/core/statements/view';
import { StatementStatusBadge } from '../../statement-status-badge';

type View = ReturnType<typeof toStatementDetailView>;

/** "Volver", the statement's account, status and period, and its actions. */
export function StatementHeader({
  view,
  busy,
  onConfirm,
  onDelete,
}: {
  view: View;
  busy: boolean;
  onConfirm: () => void;
  onDelete: () => void;
}) {
  const ts = useTranslations('statements');
  return (
    <>
      <Button variant="ghost" size="sm" className="self-start" asChild>
        <Link href="/statements">
          <ArrowLeft aria-hidden /> {ts('back')}
        </Link>
      </Button>

      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-on-background">
            {view.account}
          </h1>
          <StatementStatusBadge status={view.status} label={view.statusLabel} />
        </div>
        <p className="text-sm text-on-surface-variant">
          {view.period}
          {view.parser ? ` · ${ts('parser', { parser: view.parser })}` : ''}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {view.canConfirm ? (
            <Button onClick={onConfirm} disabled={busy}>
              <CircleCheck aria-hidden /> {ts('confirm')}
            </Button>
          ) : null}
          {view.fileHref ? (
            <Button variant="outline" asChild>
              <a href={view.fileHref} download>
                <Download aria-hidden /> {ts('download')}
              </a>
            </Button>
          ) : null}
          {view.canDelete ? (
            <Button variant="destructive" onClick={onDelete} disabled={busy}>
              <Trash2 aria-hidden /> {ts('delete')}
            </Button>
          ) : null}
        </div>
      </header>
    </>
  );
}
