import type { DayKey } from '../finance/dates';

/** Where "Cuentas y tarjetas" goes for an account, a day and a tab. */
export function accountsHref({
  account,
  archived,
  day,
  focused = false,
  tab,
}: {
  account?: string | null;
  archived: boolean;
  /** A past day (balance by day); none = today. */
  day?: DayKey | null;
  /** The screen's tab (?tab=), kept while the same view stays. */
  tab?: string | null;
  /** The account's own page (/accounts/<id>), without the other cards. */
  focused?: boolean;
}): string {
  const params = new URLSearchParams();
  if (account && !focused) params.set('account', account);
  if (archived && !focused) params.set('archived', '1');
  if (day) params.set('day', day);
  if (tab) params.set('tab', tab);
  const query = params.toString();
  const path =
    focused && account
      ? `/accounts/${encodeURIComponent(account)}`
      : '/accounts';
  return query ? `${path}?${query}` : path;
}
