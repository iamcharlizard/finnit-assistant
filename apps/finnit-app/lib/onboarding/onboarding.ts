import * as React from 'react';

import {
  ONBOARDING_VERSION,
  onboardingDecision,
} from '@finnit/core/onboarding/eligibility';

import { readItem, writeItem } from '@/lib/session/storage';

const seenListeners = new Set<() => void>();

/** The welcome slides were left (finished or skipped): don't show them again here. */
export async function markOnboardingSeen(): Promise<void> {
  await writeItem('onboarding', ONBOARDING_VERSION);
  seenListeners.forEach((listener) => listener());
}

/** Whether this device already saw the welcome slides (what's shown after them can wait for this). */
export function onboardingSeen(): boolean {
  return onboardingDecision({ stored: readItem('onboarding') }) !== 'show';
}

/** Called once the welcome slides are left (the push permission is asked after them). */
export function onOnboardingSeen(listener: () => void): () => void {
  seenListeners.add(listener);
  return () => {
    seenListeners.delete(listener);
  };
}

/**
 * Dev only: `EXPO_PUBLIC_RESET_ONBOARDING=1` (`pnpm ios:onboarding` /
 * `pnpm start:onboarding`) forgets on every launch that the welcome was
 * seen, so it shows again. Once per launch, so
 * finishing it doesn't bring it back until the next one.
 */
let resetOnLaunch = __DEV__ && process.env.EXPO_PUBLIC_RESET_ONBOARDING === '1';

/**
 * What to do for this user on this device (see `onboardingDecision`):
 * `welcomeSeenAt` is the server's (seen on any device). Seen elsewhere
 * counts as seen here too (what waits for the slides, like the push
 * prompt, goes on).
 */
export function decideOnboarding(welcomeSeenAt: string | null = null) {
  if (resetOnLaunch) {
    resetOnLaunch = false;
    void writeItem('onboarding', null);
    return 'show' as const;
  }
  const stored = readItem('onboarding');
  const decision = onboardingDecision({ stored, welcomeSeenAt });
  if (decision === 'none' && onboardingDecision({ stored }) === 'show') void markOnboardingSeen();
  return decision;
}

/** What the device alone says, without the server (and without side effects). */
export function deviceOnboardingDecision() {
  return resetOnLaunch ? ('show' as const) : onboardingDecision({ stored: readItem('onboarding') });
}

/*
 * "Ver el recorrido" from the welcome slides (a modal over the tabs): the
 * tour lives in the tabs layout, so the request goes through here.
 */
const tourListeners = new Set<() => void>();
let pendingTour = false;

export function requestTour() {
  if (tourListeners.size === 0) pendingTour = true;
  tourListeners.forEach((listener) => listener());
}

export function useOnTourRequest(callback: () => void) {
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  React.useEffect(() => {
    const listener = () => latest.current();
    tourListeners.add(listener);
    if (pendingTour) {
      pendingTour = false;
      listener();
    }
    return () => {
      tourListeners.delete(listener);
    };
  }, []);
}
