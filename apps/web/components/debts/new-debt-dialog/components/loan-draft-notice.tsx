'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Loader2, Sparkles } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';

import type { ApiLoanDraft } from '@finnit/core/debts/types';
import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * A recurring suggestion becoming a loan: "loading the draft…", then what
 * was detected (and whether the AI classified it).
 */
export function LoanDraftNotice({
  loading,
  draft,
}: {
  loading: boolean;
  draft: ApiLoanDraft | null;
}) {
  const { t } = useLocalizer();
  const tf = useTranslations('debts.loan');
  const locale = useLocale();
  return (
    <>
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-on-surface-variant">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          {tf('draftLoading')}
        </p>
      ) : null}

      {draft ? (
        <p className="flex flex-wrap items-center gap-2 rounded-input bg-track/60 p-3 text-xs text-on-background">
          {draft.classifiedBy === 'ai' ? (
            <Badge variant="brand">
              <Sparkles aria-hidden /> {t('recurring.suggestions.ai')}
            </Badge>
          ) : null}
          {tf('draftDetected', {
            count: draft.paymentsDetected,
            amount: formatMoney(
              draft.installmentAmount,
              DEFAULT_CURRENCY,
              locale,
            ),
          })}
        </p>
      ) : null}
    </>
  );
}
