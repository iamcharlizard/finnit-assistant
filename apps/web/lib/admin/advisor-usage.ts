import {
  dayKeyOf,
  monthLabel,
  monthOf,
  shiftMonth,
  timeOf,
  todayKey,
} from '@finnit/core/finance/dates';
import type { Locale } from '@finnit/core/i18n/locales';

/** Configuración global → IA → "Uso del asesor": GraphQL document and types. */

/** The API's page cap: one request brings up to this many users. */
export const ADVISOR_USAGE_PAGE = 200;

export const ADVISOR_USAGE_QUERY = `query AdvisorUsageSummary($month: String, $first: Int, $after: String) {
  advisorUsageSummary(month: $month, first: $first, after: $after) {
    month
    totals { messages calls inputTokens outputTokens cachedTokens errors averageLatencyMs }
    models { provider modelId calls inputTokens outputTokens cachedTokens errors }
    users {
      totalCount
      pageInfo { hasNextPage endCursor }
      edges { node { userId name email messages calls inputTokens outputTokens lastUsedAt } }
    }
  }
}`;

export interface AdvisorUsageTotals {
  messages: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  errors: number;
  averageLatencyMs: number | null;
}

export interface AdvisorModelUsage {
  provider: string;
  modelId: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  errors: number;
}

export interface AdvisorUserUsageNode {
  userId: string;
  name: string;
  email: string;
  messages: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  lastUsedAt: string | null;
}

export interface AdvisorUsageSummary {
  month: string;
  totals: AdvisorUsageTotals;
  models: AdvisorModelUsage[];
  users: {
    totalCount: number;
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    edges: { node: AdvisorUserUsageNode }[];
  };
}

export interface AdvisorUsageData {
  advisorUsageSummary: AdvisorUsageSummary;
}

export interface UsageMonthOption {
  /** YYYY-MM, what the API takes. */
  value: string;
  /** "Diciembre 2026". */
  label: string;
}

/** The current month (Mexico City) and the 11 before it, newest first. */
export function usageMonthOptions(
  locale: Locale,
  now: Date = new Date(),
  count = 12,
): UsageMonthOption[] {
  const current = monthOf(todayKey(now));
  return Array.from({ length: count }, (_, i) => {
    const ref = shiftMonth(current, -i);
    return {
      value: `${ref.year}-${String(ref.month).padStart(2, '0')}`,
      label: monthLabel(ref, locale),
    };
  });
}

export interface AdvisorUsageRow {
  id: string;
  /** The name, or the email when the user has none (deleted users: the id). */
  user: string;
  email: string;
  messages: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** Input + output, the list's order. */
  tokens: number;
  /** Sortable "YYYY-MM-DD HH:mm" in Mexico City, "—" without calls. */
  lastUsed: string;
}

/** Plain rows for the per-user table; dates deterministic (no Intl output). */
export function advisorUsageRows(
  edges: { node: AdvisorUserUsageNode }[],
): AdvisorUsageRow[] {
  return edges.map(({ node }) => ({
    id: node.userId,
    user: node.name || node.email || node.userId,
    email: node.email,
    messages: node.messages,
    calls: node.calls,
    inputTokens: node.inputTokens,
    outputTokens: node.outputTokens,
    tokens: node.inputTokens + node.outputTokens,
    lastUsed: node.lastUsedAt
      ? `${dayKeyOf(node.lastUsedAt)} ${timeOf(node.lastUsedAt) ?? ''}`.trim()
      : '—',
  }));
}

/** "1,234,567": grouped digits, the same on the server and in browsers. */
export function formatCount(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}${String(Math.round(Math.abs(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}
