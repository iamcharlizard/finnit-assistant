import * as React from 'react';

import type { AdvisorFormatContext } from '@finnit/core/advisor/format';

import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { useOnPrivacyUnlocked } from '@/lib/privacy/events';
import { privacyUnlockToken } from '@/lib/session/storage';

/**
 * How the advisor's figures are formatted on this phone: the user's
 * language, "Ocultar montos" (every amount masked) and the privacy PIN
 * (private amounts masked while it's locked; re-read when it's entered).
 */
export function useAdvisorFormat(): AdvisorFormatContext {
  const localizer = useLocalizer();
  const { hidden } = useAmountsVisibility();
  const [, setUnlocks] = React.useState(0);
  useOnPrivacyUnlocked(() => setUnlocks((n) => n + 1));
  const privacyLocked = !privacyUnlockToken();
  return React.useMemo(
    () => ({ localizer, hideAmounts: hidden, privacyLocked }),
    [localizer, hidden, privacyLocked],
  );
}
