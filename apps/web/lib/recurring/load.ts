import 'server-only';

import { serverGraphql } from '@/lib/api/server-graphql';
import { getLocalizer } from '@/lib/i18n/server';
import { todayKey } from '@finnit/core/finance/dates';
import {
  RECURRING_QUERY,
  recurringData,
  recurringVariables,
  type RecurringResult,
} from '@finnit/core/recurring/request';
import {
  buildRecurringAnalytics,
  type RecurringAnalytics,
} from '@finnit/core/recurring/analytics';
import {
  ESSENTIAL_PROFILE_QUERY,
  answersOf,
  type ApiEssentialProfile,
  type EssentialAnswers,
} from '@finnit/core/recurring/essentials';

export interface RecurringAnalyticsData {
  analytics: RecurringAnalytics;
  /** The questionnaire's answers; null until answered. */
  essentialAnswers: EssentialAnswers | null;
}

/**
 * The recurring payments' analysis for Análisis (by category, and what the
 * AI judged dispensable), with the questionnaire's answers. Card purchases
 * in installments are left out, as in "Pagos" → Recurrentes.
 */
export async function loadRecurringAnalytics(): Promise<RecurringAnalyticsData> {
  const [data, profile, l] = await Promise.all([
    serverGraphql<RecurringResult>(
      RECURRING_QUERY,
      recurringVariables('month', todayKey(), {
        excludeCardInstallments: true,
      }),
    ),
    serverGraphql<{ recurringEssentialProfile: ApiEssentialProfile | null }>(
      ESSENTIAL_PROFILE_QUERY,
    ).then((d) => d.recurringEssentialProfile),
    getLocalizer(),
  ]);
  return {
    analytics: buildRecurringAnalytics(recurringData(data), l),
    essentialAnswers: profile ? answersOf(profile) : null,
  };
}
