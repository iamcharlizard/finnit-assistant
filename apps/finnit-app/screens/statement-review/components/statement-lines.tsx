import * as React from 'react';
import { useTranslations } from 'use-intl';

import type { EntryCategory } from '@finnit/core/new-entry/graphql';
import { categoryOptions } from '@finnit/core/new-entry/options';
import type { LineChange } from '@finnit/core/statements/api';
import { isDebit, type StatementDetailView, type StatementLineView } from '@finnit/core/statements/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { StatementLineRow } from './statement-line-row';

/** The statement's lines, with how many are new, matched and ignored. */
export function StatementLines({
  view,
  categories,
  busy,
  onChange,
  onLink,
}: {
  view: StatementDetailView;
  categories: EntryCategory[];
  /** The line being saved, or 'statement'. */
  busy: string | null;
  onChange: (id: string, change: LineChange) => void;
  onLink: (line: StatementLineView) => void;
}) {
  const t = useTranslations('statements');
  const { locale } = useLocalizer();
  const options = React.useMemo(() => {
    const of = (type: 'expense' | 'income') => [
      { value: '', label: t('lines.categoryPlaceholder') },
      ...categoryOptions(categories, type, locale).map((o) => ({
        value: o.value,
        label: o.label,
        hint: o.group && o.group !== o.label ? o.group : undefined,
      })),
    ];
    return { expense: of('expense'), income: of('income') };
  }, [categories, locale, t]);
  const counts = view.counts;

  return (
    <TwView className="gap-2">
      <TwView className="px-1">
        <Text accessibilityRole="header" weight="bold" className="text-base">
          {t('lines.title', { count: view.lines.length })}
        </Text>
        <Text className="text-xs text-on-surface-variant">
          {view.status === 'confirmed'
            ? t('lines.summaryConfirmed', { created: counts.created, matched: counts.matched, ignored: counts.ignored })
            : t('lines.summary', { pending: counts.pending, matched: counts.matched, ignored: counts.ignored })}
        </Text>
      </TwView>
      {view.lines.length === 0 ? (
        <Text className="px-1 text-sm text-on-surface-variant">{t('lines.empty')}</Text>
      ) : (
        view.lines.map((line) => (
          <StatementLineRow
            key={line.id}
            line={line}
            editable={view.canEdit}
            busy={busy === line.id || busy === 'statement'}
            categories={isDebit(line.kind) || line.kind === 'refund' ? options.expense : options.income}
            onCategory={(categoryId) => onChange(line.id, { categoryId })}
            onStatus={(status) => onChange(line.id, { status })}
            onLink={() => onLink(line)}
            onUnlink={() => onChange(line.id, { matchedTransactionId: null })}
          />
        ))
      )}
    </TwView>
  );
}
