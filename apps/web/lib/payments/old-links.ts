import { paymentsTabOf } from '@finnit/core/recurring/tabs';

type Params = Record<string, string | string[] | undefined>;

/**
 * Where an old link to "Pagos recurrentes" (/recurring) or "Calendario"
 * (/calendar) goes now: /payments on the matching tab with the rest of its
 * query (date, view, filters), or Análisis for the recurring analytics.
 */
export function paymentsHrefOf(
  params: Params,
  from: 'recurring' | 'calendar',
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'tab' || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value])
      query.append(key, v);
  }
  const oldTab = typeof params.tab === 'string' ? params.tab : undefined;
  // The calendar's own tabs were "calendar" (now Pagos) and "summary".
  const tab =
    from === 'calendar'
      ? oldTab === 'summary'
        ? 'summary'
        : 'payments'
      : oldTab === 'calendar' ||
          query.has('date') ||
          query.has('view') ||
          query.has('month')
        ? 'payments'
        : paymentsTabOf(oldTab);
  if (tab === null) return '/analytics';
  if (tab !== 'payments') query.set('tab', tab);
  const search = query.toString();
  return search ? `/payments?${search}` : '/payments';
}
