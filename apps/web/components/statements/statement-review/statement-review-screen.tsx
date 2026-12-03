'use client';

import * as React from 'react';
import { useLocale } from 'next-intl';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { useStatementPolling } from '@/hooks/use-statement-polling';
import { todayKey } from '@finnit/core/finance/dates';
import { useLocalizer } from '@/lib/i18n/client';
import { categoryOptions } from '@finnit/core/new-entry/options';
import type { StatementReviewData } from '@/lib/statements/load';
import type { ApiStatementDetail } from '@finnit/core/statements/types';
import {
  accountsById,
  categoriesById,
  toStatementDetailView,
  type StatementLineView,
} from '@finnit/core/statements/view';
import { LinkTransactionDialog } from '../link-transaction-dialog';
import { ReprocessControl } from '../reprocess-control';
import { StatementCheckCard } from '../statement-check-card';
import { StatementFactsCard } from '../statement-facts-card';
import { StatementHeader } from './components/statement-header';
import { StatementLines } from './components/statement-lines';
import {
  StatementFailed,
  StatementProcessing,
} from './components/statement-progress';
import { useStatementActions } from './use-statement-actions';

/**
 * /statements/[id]: follows the extraction, then the review — totals and
 * their check, each line (category, ignore, link) — and "Confirmar".
 */
export function StatementReviewScreen({ data }: { data: StatementReviewData }) {
  const l = useLocalizer();
  const locale = useLocale();
  const [statement, setStatement] = React.useState<ApiStatementDetail>(
    data.statement,
  );
  const [pollStart, setPollStart] = React.useState(() => Date.now());
  const [linking, setLinking] = React.useState<StatementLineView | null>(null);
  const { timedOut } = useStatementPolling(statement, setStatement, pollStart);
  const actions = useStatementActions({
    statement,
    setStatement,
    onReprocessed: () => setPollStart(Date.now()),
  });
  const { busy } = actions;

  const accounts = React.useMemo(
    () => accountsById(data.accounts),
    [data.accounts],
  );
  const categories = React.useMemo(
    () => categoriesById(data.categories),
    [data.categories],
  );
  const options = React.useMemo(
    () => ({
      expense: categoryOptions(data.categories, 'expense', locale),
      income: categoryOptions(data.categories, 'income', locale),
    }),
    [data.categories, locale],
  );
  const view = React.useMemo(
    () => toStatementDetailView(statement, accounts, categories, todayKey(), l),
    [statement, accounts, categories, l],
  );
  const working =
    statement.status === 'uploaded' || statement.status === 'processing';

  return (
    <div className="flex flex-col gap-5">
      <StatementHeader
        view={view}
        busy={busy !== null}
        onConfirm={() => actions.askConfirm(view.counts.pending, view.account)}
        onDelete={actions.askDelete}
      />

      {working ? <StatementProcessing timedOut={timedOut} /> : null}
      {view.status === 'failed' ? (
        <StatementFailed message={view.errorMessage} />
      ) : null}

      {view.canReprocess ? (
        <ReprocessControl
          busy={busy !== null}
          onReprocess={(p) => void actions.reprocess(p)}
        />
      ) : null}

      {!working && view.status !== 'failed' ? (
        <div className="grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @3xl:items-start">
          <div className="flex flex-col gap-5">
            <StatementCheckCard check={view.check} />
            <StatementFactsCard facts={view.facts} />
          </div>
          <StatementLines
            view={view}
            busy={busy}
            options={options}
            onChange={(id, change) => void actions.changeLine(id, change)}
            onLink={setLinking}
          />
        </div>
      ) : null}

      {linking ? (
        <LinkTransactionDialog
          accountId={view.accountId}
          line={linking}
          currency={statement.currency}
          onClose={() => setLinking(null)}
          onPick={(transactionId) => {
            const id = linking.id;
            setLinking(null);
            void actions.changeLine(id, {
              matchedTransactionId: transactionId,
            });
          }}
        />
      ) : null}
      <ConfirmDialog request={actions.confirm} onClose={actions.closeConfirm} />
    </div>
  );
}
