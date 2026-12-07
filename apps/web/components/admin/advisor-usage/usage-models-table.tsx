'use client';

import { useTranslations } from 'next-intl';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@finnit/ui/components/ui/table';

import { formatCount, type AdvisorModelUsage } from '@/lib/admin/advisor-usage';

const NUM = 'text-right tabular-nums whitespace-nowrap';

/** The month's calls and tokens per model (a handful of rows, no paging). */
export function UsageModelsTable({ models }: { models: AdvisorModelUsage[] }) {
  const t = useTranslations('admin.ai.usage');
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-on-background">
        {t('modelsTitle')}
      </h3>
      <div className="overflow-x-auto rounded-card border border-outline bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('columns.model')}</TableHead>
              <TableHead className={NUM}>{t('columns.calls')}</TableHead>
              <TableHead className={NUM}>{t('columns.inputTokens')}</TableHead>
              <TableHead className={NUM}>{t('columns.outputTokens')}</TableHead>
              <TableHead className={NUM}>{t('columns.cachedTokens')}</TableHead>
              <TableHead className={NUM}>{t('columns.errors')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((m) => (
              <TableRow key={`${m.provider}|${m.modelId}`}>
                <TableCell>
                  <span className="block font-medium">{m.modelId}</span>
                  <span className="block text-xs text-on-surface-variant">
                    {m.provider}
                  </span>
                </TableCell>
                <TableCell className={NUM}>{formatCount(m.calls)}</TableCell>
                <TableCell className={NUM}>
                  {formatCount(m.inputTokens)}
                </TableCell>
                <TableCell className={NUM}>
                  {formatCount(m.outputTokens)}
                </TableCell>
                <TableCell className={NUM}>
                  {formatCount(m.cachedTokens)}
                </TableCell>
                <TableCell
                  className={m.errors > 0 ? `${NUM} text-expense` : NUM}
                >
                  {formatCount(m.errors)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
