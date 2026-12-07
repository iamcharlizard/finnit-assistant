import { advisorGate } from '@finnit/core/advisor/consent';
import type { AdvisorStatus } from '@finnit/core/advisor/request';

/** What an advisor screen shows: loading, a reason it can't, the consent, or the advisor. */
export type AdvisorScreenGate = 'loading' | 'offline' | 'error' | 'disabled' | 'consent' | 'ai_unavailable' | 'ready';

/**
 * The advisor needs a connection (nothing of it is kept on the phone):
 * offline without a status in memory says so; with one, the screen still
 * shows what it loaded.
 */
export function screenGate({
  status,
  online,
  fetching,
  failed,
}: {
  status: AdvisorStatus | null;
  online: boolean;
  fetching: boolean;
  failed: boolean;
}): AdvisorScreenGate {
  if (!status) {
    if (!online) return 'offline';
    if (fetching) return 'loading';
    if (failed) return 'error';
    return 'loading';
  }
  return advisorGate(status);
}
