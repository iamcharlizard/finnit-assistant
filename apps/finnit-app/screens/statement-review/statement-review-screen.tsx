import * as React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useTranslations } from 'use-intl';

import { todayKey } from '@finnit/core/finance/dates';
import type { Connection } from '@finnit/core/finance/types';
import type { EntryCategory } from '@finnit/core/new-entry/graphql';
import { STATEMENT_REVIEW_QUERY } from '@finnit/core/statements/request';
import type { ApiStatementDetail, StatementAccount } from '@finnit/core/statements/types';
import { STATUS_BADGE, accountsById, categoriesById, isWorking, maskStatementDetailView, toStatementDetailView, type StatementLineView } from '@finnit/core/statements/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Text } from '@finnit/ui-native/components/ui/text';

import { Screen } from '@/components/shell/screen';
import { useView } from '@/lib/graphql/use-view';
import { useMaskedView } from '@/lib/privacy/use-masked';

import { LinkLineSheet } from './components/link-line-sheet';
import { StatementActions } from './components/statement-actions';
import { StatementLines } from './components/statement-lines';
import { StatementSummary } from './components/statement-summary';
import { useStatementActions } from './use-statement-actions';

/**
 * /statements/[id] (the web's review): follows the extraction, then the
 * review — totals and their check, each line (category, ignore, link) —
 * "Confirmar", "Eliminar", "Reprocesar" and the PDF.
 */
export function StatementReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTranslations('statements');
  const today = todayKey();
  const { view, loading, error, refreshing, refresh } = useView({
    query: STATEMENT_REVIEW_QUERY,
    variables: { id },
    build: (data: { statementImport: ApiStatementDetail; accounts: Connection<StatementAccount>; categories: EntryCategory[] }, l) => ({
      detail: toStatementDetailView(
        data.statementImport,
        accountsById(data.accounts.edges.map((e) => e.node)),
        categoriesById(data.categories),
        today,
        l,
      ),
      currency: data.statementImport.currency,
      categories: data.categories,
    }),
  });
  const actions = useStatementActions(id, refresh);
  const [linking, setLinking] = React.useState<StatementLineView | null>(null);
  const detail = view?.detail;
  // "Ocultar montos": the totals, the check and the lines as shown.
  const shown = useMaskedView(detail, maskStatementDetailView);
  // While the server reads it, ask again every few seconds.
  const working = detail ? isWorking(detail.status) : false;
  React.useEffect(() => {
    if (!working) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [working, refresh]);

  return (
    <Screen
      title={detail?.account ?? t('title')}
      subtitle={detail?.period}
      back
      withBottomNav={false}
      loading={loading}
      error={error}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {view && detail && shown ? (
        <TwView className="gap-4">
          <TwView className="flex-row flex-wrap items-center gap-2 px-1">
            <Badge variant={STATUS_BADGE[detail.status]} label={detail.statusLabel} />
            {detail.parser ? <Text className="text-xs text-on-surface-variant">{t('parser', { parser: detail.parser })}</Text> : null}
          </TwView>
          <StatementActions
            view={shown}
            busy={actions.busy}
            onConfirm={() => actions.askConfirm(detail.counts.pending, detail.account)}
            onDownload={() => void actions.openPdf()}
            onDelete={actions.askDelete}
            onReprocess={(parser) => void actions.reprocess(parser)}
          />
          {working ? <Text className="px-1 text-sm text-on-surface-variant">{t('processingHint')}</Text> : null}
          {detail.status === 'failed' ? (
            <TwView className="gap-1 px-1">
              <Text weight="bold" className="text-sm text-expense">
                {t('failedTitle')}
              </Text>
              {detail.errorMessage ? <Text className="text-sm text-expense">{detail.errorMessage}</Text> : null}
            </TwView>
          ) : null}
          {!working && detail.status !== 'failed' ? (
            <>
              <StatementSummary view={shown} />
              <StatementLines
                view={shown}
                categories={view.categories}
                busy={actions.busy}
                onChange={(lineId, change) => void actions.changeLine(lineId, change)}
                onLink={setLinking}
              />
            </>
          ) : null}
        </TwView>
      ) : null}
      {linking && detail ? (
        <LinkLineSheet
          accountId={detail.accountId}
          line={linking}
          currency={view?.currency ?? 'MXN'}
          onClose={() => setLinking(null)}
          onPick={(transactionId) => {
            const lineId = linking.id;
            setLinking(null);
            void actions.changeLine(lineId, { matchedTransactionId: transactionId });
          }}
        />
      ) : null}
    </Screen>
  );
}
