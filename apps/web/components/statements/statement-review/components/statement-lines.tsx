'use client';

import { useTranslations } from 'next-intl';

import type { PickerOption } from '@finnit/core/new-entry/options';
import type { LineChange } from '@finnit/core/statements/api';
import {
  isDebit,
  type StatementLineView,
  type toStatementDetailView,
} from '@finnit/core/statements/view';
import { StatementLineRow } from '../../statement-line-row';

type View = ReturnType<typeof toStatementDetailView>;

/** The statement's lines, with how many are pending, matched and ignored. */
export function StatementLines({
  view,
  busy,
  options,
  onChange,
  onLink,
}: {
  view: View;
  /** The line being saved, or 'statement'. */
  busy: string | null;
  options: { expense: PickerOption[]; income: PickerOption[] };
  onChange: (id: string, change: LineChange) => void;
  onLink: (line: StatementLineView) => void;
}) {
  const ts = useTranslations('statements');
  const counts = view.counts;
  return (
    <section aria-labelledby="statement-lines" className="min-w-0">
      <h2
        id="statement-lines"
        className="px-1 text-base font-bold text-on-background"
      >
        {ts('lines.title', { count: view.lines.length })}
      </h2>
      <p className="mb-3 px-1 text-xs text-on-surface-variant">
        {view.status === 'confirmed'
          ? ts('lines.summaryConfirmed', {
              created: counts.created,
              matched: counts.matched,
              ignored: counts.ignored,
            })
          : ts('lines.summary', {
              pending: counts.pending,
              matched: counts.matched,
              ignored: counts.ignored,
            })}
      </p>
      {view.lines.length === 0 ? (
        <p className="px-1 text-sm text-on-surface-variant">
          {ts('lines.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {view.lines.map((line) => (
            <StatementLineRow
              key={line.id}
              line={line}
              editable={view.canEdit}
              busy={busy === line.id || busy === 'statement'}
              categories={
                isDebit(line.kind) || line.kind === 'refund'
                  ? options.expense
                  : options.income
              }
              onCategory={(categoryId) => onChange(line.id, { categoryId })}
              onStatus={(status) => onChange(line.id, { status })}
              onLink={() => onLink(line)}
              onUnlink={() => onChange(line.id, { matchedTransactionId: null })}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
