import 'server-only';

import { serverGraphql } from '@/lib/api/server-graphql';
import { getLocalizer } from '@/lib/i18n/server';
import { monthOf, todayKey } from '@finnit/core/finance/dates';
import {
  DASHBOARD_QUERY,
  dashboardData,
  dashboardVariables,
  type DashboardResult,
} from '@finnit/core/dashboard/request';
import { buildDashboardView, type DashboardView } from '@finnit/core/dashboard/view';
import {
  FINANCIAL_HEALTH_QUERY,
  type ApiFinancialHealth,
} from '@finnit/core/health/view';

/** Everything the dashboard shows, in one request. */
export async function loadDashboard(): Promise<DashboardView> {
  const today = todayKey();
  const [data, l] = await Promise.all([
    serverGraphql<DashboardResult>(DASHBOARD_QUERY, dashboardVariables(today)),
    getLocalizer(),
  ]);
  return buildDashboardView(dashboardData(data), { today, month: monthOf(today) }, l);
}

/**
 * The financial health card's figures (no AI, not behind the advisor flag).
 * Secondary: its own request so a failure (or an API without it yet) leaves
 * the rest of Inicio alone; null hides the card.
 */
export async function loadFinancialHealth(): Promise<ApiFinancialHealth | null> {
  try {
    const data = await serverGraphql<{ financialHealth: ApiFinancialHealth }>(
      FINANCIAL_HEALTH_QUERY,
    );
    return data.financialHealth ?? null;
  } catch {
    return null;
  }
}
