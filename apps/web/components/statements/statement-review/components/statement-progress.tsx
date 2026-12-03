'use client';

import { useTranslations } from 'next-intl';
import { Loader2, TriangleAlert } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { Card } from '@finnit/ui/components/ui/card';

/** The statement is still being read (or it is taking too long). */
export function StatementProcessing({ timedOut }: { timedOut: boolean }) {
  const ts = useTranslations('statements');
  return (
    <Card
      className="flex-row items-start gap-3 rounded-[20px] p-5"
      aria-live="polite"
    >
      <Loader2
        aria-hidden
        className="mt-0.5 size-5 shrink-0 animate-spin text-brand-ink motion-reduce:animate-none"
      />
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-on-background">
          {timedOut ? ts('timeout') : ts('processing')}
        </p>
        {timedOut ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => window.location.reload()}
          >
            {ts('reload')}
          </Button>
        ) : (
          <p className="text-xs text-on-surface-variant">
            {ts('processingHint')}
          </p>
        )}
      </div>
    </Card>
  );
}

/** The statement couldn't be read, and why when the server says. */
export function StatementFailed({ message }: { message: string | null }) {
  const ts = useTranslations('statements');
  return (
    <Card className="gap-3 rounded-[20px] border-expense/40 p-5">
      <p className="flex items-center gap-2 text-sm font-bold text-expense">
        <TriangleAlert aria-hidden className="size-5" />
        {ts('failedTitle')}
      </p>
      {message ? (
        <p className="text-sm text-on-surface-variant">{message}</p>
      ) : null}
    </Card>
  );
}
