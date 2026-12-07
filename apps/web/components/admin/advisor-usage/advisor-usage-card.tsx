'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { BodyMd } from '@finnit/ui/components/ui/typography';
import { isLocale } from '@finnit/core/i18n/locales';

import {
  ADVISOR_USAGE_PAGE,
  ADVISOR_USAGE_QUERY,
  advisorUsageRows,
  usageMonthOptions,
  type AdvisorUsageData,
  type AdvisorUsageSummary,
} from '@/lib/admin/advisor-usage';
import { adminErrorMessage } from '@/lib/admin/errors';
import { gql } from '@/lib/graphql/client';
import { UsageKpis } from './usage-kpis';
import { UsageModelsTable } from './usage-models-table';
import { UsageUsersTable } from './usage-users-table';

/** Configuración global → IA: the advisor's messages, calls and tokens per month. */
export function AdvisorUsageCard() {
  const t = useTranslations('admin.ai.usage');
  const ta = useTranslations();
  const locale = useLocale();
  const months = React.useMemo(
    () => usageMonthOptions(isLocale(locale) ? locale : 'es'),
    [locale],
  );
  const [month, setMonth] = React.useState(months[0]?.value ?? '');
  const [summary, setSummary] = React.useState<AdvisorUsageSummary | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const fetchPage = React.useCallback(
    (after?: string | null) =>
      gql<AdvisorUsageData>(ADVISOR_USAGE_QUERY, {
        month,
        first: ADVISOR_USAGE_PAGE,
        after: after ?? null,
      }).then((data) => data.advisorUsageSummary),
    [month],
  );

  React.useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    fetchPage()
      .then((data) => live && setSummary(data))
      .catch((e) => live && setError(adminErrorMessage(e, ta)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [fetchPage, ta]);

  async function loadMore() {
    if (!summary?.users.pageInfo.endCursor) return;
    setLoadingMore(true);
    try {
      const next = await fetchPage(summary.users.pageInfo.endCursor);
      setSummary({
        ...summary,
        users: {
          ...next.users,
          edges: [...summary.users.edges, ...next.users.edges],
        },
      });
    } catch (e) {
      setError(adminErrorMessage(e, ta));
    } finally {
      setLoadingMore(false);
    }
  }

  const rows = React.useMemo(
    () => (summary ? advisorUsageRows(summary.users.edges) : []),
    [summary],
  );

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </div>
        <Select value={month} onValueChange={setMonth}>
          <SelectTrigger aria-label={t('month')} className="min-h-11 w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {months.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>

      {error ? (
        <p role="alert" className="text-[13px] text-expense">
          {error}
        </p>
      ) : null}

      {loading && !summary ? (
        <BodyMd className="text-on-surface-variant">
          {ta('common.loading')}
        </BodyMd>
      ) : summary ? (
        <div className="flex flex-col gap-4" aria-busy={loading || undefined}>
          <UsageKpis totals={summary.totals} />
          {summary.users.totalCount === 0 ? (
            <BodyMd className="rounded-xl bg-track p-4 text-center text-on-surface-variant">
              {t('empty')}
            </BodyMd>
          ) : (
            <>
              {summary.models.length > 0 ? (
                <UsageModelsTable models={summary.models} />
              ) : null}
              <section className="flex flex-col gap-2">
                <h3 className="flex items-baseline justify-between gap-2 text-sm font-semibold text-on-background">
                  {t('usersTitle')}
                  <span className="text-xs font-normal text-on-surface-variant">
                    {t('usersCount', { count: summary.users.totalCount })}
                  </span>
                </h3>
                <UsageUsersTable rows={rows} />
                {summary.users.pageInfo.hasNextPage ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-center"
                    disabled={loadingMore}
                    onClick={() => void loadMore()}
                  >
                    {t('loadMore')}
                  </Button>
                ) : null}
              </section>
            </>
          )}
        </div>
      ) : null}
    </Card>
  );
}
