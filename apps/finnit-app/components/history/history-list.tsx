import * as React from 'react';
import { useTranslations } from 'use-intl';

import { indexCategories } from '@finnit/core/finance/categories';
import { monthName, type DayKey } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import { groupByDay } from '@finnit/core/finance/transactions';
import type {
  ApiCategory,
  ApiTransaction,
  Connection,
} from '@finnit/core/finance/types';
import { requestErrorMessage } from '@finnit/core/graphql/request';
import {
  HISTORY_MAX_SHOWN,
  HISTORY_PAGE_SIZE,
  monthLinks,
  toApiFilters,
  withPeriod,
  type HistoryFilters,
} from '@finnit/core/history/filters';
import {
  TRANSACTIONS_PAGE_QUERY,
  dayNet,
  groupTransfers,
  toTransactionPage,
  type TransactionPage,
} from '@finnit/core/history/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';
import { LabelSm } from '@finnit/ui-native/components/ui/typography';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useMaskMoney } from '@/lib/privacy/use-masked';
import { useOnScrollEnd } from '@/components/shell/screen-scroll';
import { StickyGroup } from '@/components/shell/sticky';
import { HistoryEmpty } from './history-empty';
import { HistoryRow } from './history-row';
import { TransferGroupCard } from './transfer-group-card';

/** Movements grouped by day (a transfer's two sides as one item), with "Cargar más" (the web's HistoryList). */
export function HistoryList({
  initial,
  filters,
  categories,
  today,
  onFiltersChange,
}: {
  initial: TransactionPage;
  filters: HistoryFilters;
  categories: ApiCategory[];
  today: DayKey;
  onFiltersChange: (next: HistoryFilters) => void;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const gql = useGql();
  const maskMoney = useMaskMoney();
  const [page, setPage] = React.useState(initial);
  const [seed, setSeed] = React.useState(initial);
  const filtersKey = JSON.stringify(toApiFilters(filters));
  const [seedFilters, setSeedFilters] = React.useState(filtersKey);
  if (seed !== initial) {
    setSeed(initial);
    setSeedFilters(filtersKey);
    // The same filters refreshed (an edit, a sync) with more rows loaded
    // than its first page: keep showing them until the effect below
    // brings them all back, so the list doesn't shrink and the scroll
    // doesn't jump up. Other filters start over.
    const keep = seedFilters === filtersKey && initial.hasNextPage && page.rows.length > initial.rows.length;
    if (!keep) setPage(initial);
  }
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const index = React.useMemo(() => indexCategories(categories), [categories]);
  // How many rows were loaded: a refresh (after an edit) brings them all
  // back, not only the first page.
  const loaded = React.useRef(initial.rows.length);
  React.useEffect(() => {
    loaded.current = page.rows.length;
  }, [page.rows.length]);
  React.useEffect(() => {
    const wanted = Math.min(HISTORY_MAX_SHOWN, loaded.current);
    if (wanted <= initial.rows.length || !initial.hasNextPage) return;
    let live = true;
    gql<{ transactions: Connection<ApiTransaction> }>(TRANSACTIONS_PAGE_QUERY, {
      first: wanted,
      after: null,
      filters: toApiFilters(filters),
    })
      .then(
        ({ transactions }) =>
          live && setPage(toTransactionPage(transactions, index, l)),
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // Only when a refresh brings a new first page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const groups = React.useMemo(
    () =>
      groupByDay(page.rows, today, l.locale).map((group) => ({
        ...group,
        items: groupTransfers(group.rows, l),
      })),
    [page.rows, today, l],
  );
  const links = monthLinks(filters, today);
  const previous = links
    ? {
        label: t('history.previousMonth', {
          month: monthName(links.prev, l.locale),
        }),
        onPress: () => onFiltersChange(withPeriod(filters, links.prev)),
      }
    : null;

  // Infinite scroll: the next page loads as the end comes near.
  useOnScrollEnd(() => {
    if (!error) void loadMore();
  });

  async function loadMore() {
    if (!page.hasNextPage || loading) return;
    setLoading(true);
    setError(null);
    try {
      const { transactions } = await gql<{
        transactions: Connection<ApiTransaction>;
      }>(TRANSACTIONS_PAGE_QUERY, {
        first: HISTORY_PAGE_SIZE,
        after: page.endCursor,
        filters: toApiFilters(filters),
      });
      const next = toTransactionPage(transactions, index, l);
      setPage((current) => {
        const seen = new Set(current.rows.map((r) => r.id));
        return {
          ...next,
          rows: [...current.rows, ...next.rows.filter((r) => !seen.has(r.id))],
        };
      });
    } catch (e) {
      setError(requestErrorMessage(e, l.t));
    } finally {
      setLoading(false);
    }
  }

  if (page.rows.length === 0)
    return (
      <HistoryEmpty
        filters={filters}
        previous={previous}
        onFiltersChange={onFiltersChange}
      />
    );

  return (
    <TwView>
      <Text
        accessibilityLiveRegion="polite"
        className="mb-4 px-1 text-xs text-on-surface-variant"
      >
        {t('history.count', {
          shown: String(page.rows.length),
          total: page.totalCount,
        })}
      </Text>
      {groups.map((group) => {
        const net = dayNet(group.rows);
        return (
          <StickyGroup
            key={group.day}
            className="mb-8"
            heading={
              // An opaque pill (like the web's), so stuck it reads over the rows.
              <TwView className="mb-3 flex-row items-baseline justify-between gap-3 rounded-full border border-glass-border bg-popover px-4 py-2">
                <LabelSm accessibilityRole="header">{group.heading}</LabelSm>
                {net && net.amount !== 0 ? (
                  <Text
                    weight="bold"
                    className={cn(
                      'text-xs',
                      net.amount > 0
                        ? 'text-income'
                        : 'text-on-surface-variant',
                    )}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {maskMoney(
                      formatMoney(net.amount, net.currency, l.locale, {
                        sign: 'always',
                      }),
                    )}
                  </Text>
                ) : null}
              </TwView>
            }
          >
            <TwView className="gap-2">
              {group.items.map((item) =>
                item.kind === 'transfer' ? (
                  <TransferGroupCard key={item.key} group={item} />
                ) : (
                  <HistoryRow key={item.row.id} row={item.row} />
                ),
              )}
            </TwView>
          </StickyGroup>
        );
      })}
      {error ? (
        <Text accessibilityRole="alert" className="mb-3 text-sm text-expense">
          {error}
        </Text>
      ) : null}
      {page.hasNextPage ? (
        loading ? (
          <Text
            accessibilityLiveRegion="polite"
            className="py-3 text-center text-xs text-on-surface-variant"
          >
            {t('common.loading')}
          </Text>
        ) : (
          <Button
            variant="ghost"
            className="w-full"
            label={t('common.loadMore')}
            onPress={loadMore}
          />
        )
      ) : previous ? (
        <Button
          variant="outline"
          className="w-full"
          label={previous.label}
          onPress={previous.onPress}
        />
      ) : null}
    </TwView>
  );
}
