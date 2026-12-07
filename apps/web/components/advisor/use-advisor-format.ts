'use client';

import * as React from 'react';

import { useAmountsVisibility } from '@/components/privacy/amounts-visibility';
import { useSessionUser } from '@/components/session-provider';
import { useLocalizer } from '@/lib/i18n/client';
import type { AdvisorFormatContext } from '@finnit/core/advisor/format';
import { needsPinToShow } from '@finnit/core/privacy/amounts';
import { todayKey } from '@finnit/core/finance/dates';

/**
 * How advisor values are shown here: the user's language, "Ocultar montos"
 * (every amount masked) and the privacy PIN (private amounts masked while
 * it's locked).
 */
export function useAdvisorFormat(): AdvisorFormatContext {
  const localizer = useLocalizer();
  const { hidden } = useAmountsVisibility();
  const { privacy } = useSessionUser();
  const locked = needsPinToShow(privacy);
  return React.useMemo(
    () => ({
      localizer,
      hideAmounts: hidden,
      privacyLocked: locked,
      today: todayKey(),
    }),
    [localizer, hidden, locked],
  );
}
