import * as React from 'react';
import { useTranslations } from 'use-intl';
import { ChevronRight, FileText, TriangleAlert } from 'lucide-react-native';

import type { Connection } from '@finnit/core/finance/types';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import { STATEMENTS_PAGE_SIZE, STATEMENTS_QUERY } from '@finnit/core/statements/queries';
import type { ApiStatementImport, StatementAccount } from '@finnit/core/statements/types';
import { STATUS_BADGE, accountsById, maskStatementListItem, toStatementListItem, type StatementListItem } from '@finnit/core/statements/view';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useOnScrollEnd } from '@/components/shell/screen-scroll';
import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';

export interface StatementsPage {
  items: StatementListItem[];
  totalCount: number;
  endCursor: string | null;
  hasNextPage: boolean;
}

/**
 * The uploaded statements with "{shown} de {total}": the next page loads as
 * the end of the screen comes near (or with "Cargar más").
 */
export function StatementList({
  initial,
  accounts,
  onOpen,
}: {
  initial: StatementsPage;
  accounts: StatementAccount[];
  onOpen: (id: string) => void;
}) {
  const t = useTranslations('statements');
  const l = useLocalizer();
  const gql = useGql();
  const { hidden } = useAmountsVisibility();
  const [page, setPage] = React.useState(initial);
  const [seed, setSeed] = React.useState(initial);
  // A refresh brings a new first page.
  if (seed !== initial) {
    setSeed(initial);
    setPage(initial);
  }
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const byId = React.useMemo(() => accountsById(accounts), [accounts]);

  useOnScrollEnd(() => {
    if (!error) void loadMore();
  });

  async function loadMore() {
    if (!page.hasNextPage || loading) return;
    setLoading(true);
    setError(null);
    try {
      const { statementImports: next } = await gql<{ statementImports: Connection<ApiStatementImport> }>(STATEMENTS_QUERY, {
        first: STATEMENTS_PAGE_SIZE,
        after: page.endCursor,
      });
      setPage((current) => ({
        items: [...current.items, ...next.edges.map((e) => toStatementListItem(e.node, byId, l))],
        totalCount: next.totalCount,
        endCursor: next.pageInfo.endCursor,
        hasNextPage: next.pageInfo.hasNextPage,
      }));
    } catch (e) {
      setError(requestErrorMessage(e, l.t));
    } finally {
      setLoading(false);
    }
  }

  return (
    <TwView className="gap-2">
      <Text accessibilityLiveRegion="polite" className="px-1 text-xs text-on-surface-variant">
        {t('count', { shown: String(page.items.length), total: page.totalCount })}
      </Text>
      {(hidden ? page.items.map(maskStatementListItem) : page.items).map((item) => (
        <TwPressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={`${item.account}, ${item.period}, ${item.statusLabel}`}
          onPress={() => onOpen(item.id)}
          className="flex-row items-center gap-3 rounded-2xl bg-surface p-4 active:bg-accent"
        >
          <TwView className="size-11 items-center justify-center rounded-chip bg-track">
            <Icon icon={FileText} size={20} color="--on-surface-variant" />
          </TwView>
          <TwView className="min-w-0 flex-1 gap-0.5">
            <TwView className="flex-row flex-wrap items-center gap-2">
              <Text weight="medium" numberOfLines={1} className="shrink text-sm">
                {item.account}
              </Text>
              <Badge variant={STATUS_BADGE[item.status]} label={item.statusLabel} />
            </TwView>
            <Text className="text-xs text-on-surface-variant">
              {item.period} · {t('uploadedOn', { date: item.uploadedOn })}
            </Text>
            {item.balance ? <Text className="text-xs text-on-surface-variant">{t('balance', { amount: item.balance })}</Text> : null}
            {item.difference ? (
              <TwView className="flex-row items-center gap-1">
                <Icon icon={TriangleAlert} size={14} color="--expense" />
                <Text weight="medium" className="text-xs text-expense">
                  {t('differenceShort', { amount: item.difference })}
                </Text>
              </TwView>
            ) : null}
          </TwView>
          <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
        </TwPressable>
      ))}
      {error ? <Text className="px-1 text-sm text-expense">{error}</Text> : null}
      {page.hasNextPage ? (
        <Button
          variant="outline"
          label={loading ? l.t('common.loading') : l.t('common.loadMore')}
          disabled={loading}
          onPress={() => void loadMore()}
        />
      ) : null}
    </TwView>
  );
}
