import * as React from 'react';
import { useFocusEffect } from 'expo-router';

import {
  EMPTY_PROGRESS,
  buildChecklistView,
  signalsOf,
  type OnboardingSignalsResult,
} from '@finnit/core/onboarding/checklist';
import type { GuideContext, GuideKey } from '@finnit/core/onboarding/guides';
import { ONBOARDING_SIGNALS_QUERY } from '@finnit/core/onboarding/request';

import { useBankSyncState } from '@/lib/banks/bank-sync-available';
import { useFeature } from '@/lib/features/features-provider';
import { useView } from '@/lib/graphql/use-view';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useOnTransactionsChanged } from '@/lib/transactions/events';

import { useOnboardingProgress } from './progress-store';

const NO_VARIABLES = {};

/**
 * "Configura tu cuenta": the user's data (signals the offline copy
 * answers), their progress (server, cached and queued offline) and what
 * the guides may mention (bank sync, the advisor's flag, a credit card).
 * Reloads after a change anywhere and when its screen comes back.
 */
export function useOnboarding() {
  const l = useLocalizer();
  const bankSync = useBankSyncState();
  const advisor = useFeature('advisor');
  const { progress, mark, reload } = useOnboardingProgress();
  const signals = useView({
    query: ONBOARDING_SIGNALS_QUERY,
    variables: NO_VARIABLES,
    build: (data: OnboardingSignalsResult) => signalsOf(data),
  });
  const refreshSignals = signals.refresh;

  useOnTransactionsChanged(() => void refreshSignals());
  // Categories, automatic names and settings don't announce changes: look
  // again when the screen shows up again (not on its first focus).
  const focused = React.useRef(false);
  useFocusEffect(
    React.useCallback(() => {
      if (focused.current) void refreshSignals();
      focused.current = true;
    }, [refreshSignals]),
  );

  const hasCreditCard = signals.view?.hasCreditCard ?? false;
  const ctx = React.useMemo<GuideContext>(
    () => ({ bankSync, advisor, hasCreditCard }),
    [bankSync, advisor, hasCreditCard],
  );

  const view = React.useMemo(
    () => (signals.view ? buildChecklistView(signals.view, progress ?? EMPTY_PROGRESS, ctx, l.t) : null),
    [signals.view, progress, ctx, l],
  );

  return {
    /** Null until the signals loaded. */
    view,
    ctx,
    progress,
    /** The guide was read (or its flow opened). */
    markGuide: React.useCallback((guide: GuideKey) => mark({ kind: 'guide', guide, state: 'seen' }), [mark]),
    skip: React.useCallback((guide: GuideKey) => mark({ kind: 'guide', guide, state: 'skipped' }), [mark]),
    undoSkip: React.useCallback((guide: GuideKey) => mark({ kind: 'guide', guide, state: 'reset' }), [mark]),
    setHidden: React.useCallback((hidden: boolean) => mark({ kind: 'hidden', hidden }), [mark]),
    reload: React.useCallback(() => Promise.all([reload(), refreshSignals()]), [reload, refreshSignals]),
  };
}
