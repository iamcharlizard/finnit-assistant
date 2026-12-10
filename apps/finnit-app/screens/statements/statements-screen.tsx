import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { FileText } from 'lucide-react-native';

import type { Connection } from '@finnit/core/finance/types';
import { STATEMENTS_PAGE_SIZE } from '@finnit/core/statements/queries';
import { STATEMENTS_QUERY } from '@finnit/core/statements/request';
import type { ApiStatementImport, StatementAccount } from '@finnit/core/statements/types';
import { accountsById, toStatementListItem, uploadAccountOptions } from '@finnit/core/statements/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { EmptyState } from '@finnit/ui-native/components/ui/empty-state';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { StatementUpload } from '@/components/statements/statement-upload';
import { Screen } from '@/components/shell/screen';
import { useView } from '@/lib/graphql/use-view';
import { useFileJobs } from '@/lib/offline/use-sync-state';

import { QueuedUploads } from './components/queued-uploads';
import { StatementList } from './components/statement-list';

/** Estados de cuenta: upload a card's PDF and follow the ones uploaded. */
export function StatementsScreen() {
  const t = useTranslations('statements');
  const tOffline = useTranslations('offline');
  const router = useRouter();
  const params = useLocalSearchParams<{ account?: string }>();
  const { view, loading, error, refreshing, refresh } = useView({
    query: STATEMENTS_QUERY,
    variables: { first: STATEMENTS_PAGE_SIZE },
    build: (data: { statementImports: Connection<ApiStatementImport>; accounts: Connection<StatementAccount> }, l) => {
      const accounts = data.accounts.edges.map((e) => e.node);
      const byId = accountsById(accounts);
      const list = data.statementImports;
      return {
        page: {
          items: list.edges.map((e) => toStatementListItem(e.node, byId, l)),
          totalCount: list.totalCount,
          endCursor: list.pageInfo.endCursor,
          hasNextPage: list.pageInfo.hasNextPage,
        },
        accounts,
        cards: uploadAccountOptions(accounts),
      };
    },
  });
  const open = (id: string) => router.push({ pathname: '/statements/[id]', params: { id } });
  const queued = useFileJobs().filter((job) => job.kind === 'statement');
  const queuedCount = React.useRef(queued.length);
  React.useEffect(() => {
    if (queued.length < queuedCount.current) refresh();
    queuedCount.current = queued.length;
  }, [queued.length, refresh]);

  return (
    <Screen title={t('title')} help={t('subtitle')} loading={loading} error={error} refreshing={refreshing} onRefresh={refresh}>
      {view ? (
        <TwView className="gap-5">
          <StatementUpload
            cards={view.cards}
            initialAccountId={params.account}
            onUploaded={(id) => {
              toast.info(t('processing'), { description: t('processingHint') });
              refresh();
              open(id);
            }}
            onQueued={() => toast.warning(tOffline('files.statementQueued'))}
          />
          <Text accessibilityRole="header" weight="bold" className="px-1 text-lg">
            {t('listTitle')}
          </Text>
          <QueuedUploads jobs={queued} cards={view.cards} />
          {view.page.items.length === 0 && queued.length === 0 ? (
            <EmptyState icon={FileText} title={t('emptyTitle')} description={t('emptyDescription')} />
          ) : view.page.items.length > 0 ? (
            <StatementList initial={view.page} accounts={view.accounts} onOpen={open} />
          ) : null}
        </TwView>
      ) : null}
    </Screen>
  );
}
