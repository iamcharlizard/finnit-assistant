import type { GqlRunner } from '../graphql/request';
import { FINANCIAL_HEALTH_QUERY, type ApiFinancialHealth } from './view';

/** The Inicio card's figures (JWT only; not behind the advisor flag). */
export async function fetchFinancialHealth(
  run: GqlRunner,
): Promise<ApiFinancialHealth> {
  const data = await run<{ financialHealth: ApiFinancialHealth }>(
    FINANCIAL_HEALTH_QUERY,
  );
  return data.financialHealth;
}
