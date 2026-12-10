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
 * `welcomeSeenAt` is the server's (seen on any device) and, once
 * `serverKnown`, the server alone decides: a new user sees the slides on a
 * phone where someone else already did. The device's flag follows the
 * answer (what waits for the slides, like the push prompt, reads it).
 */
export function decideOnboarding(welcomeSeenAt: string | null = null, serverKnown = false) {
  if (resetOnLaunch) {
    resetOnLaunch = false;
    void writeItem('onboarding', null);
    return 'show' as const;
  }
  const stored = readItem('onboarding');
  const decision = onboardingDecision({ stored, welcomeSeenAt, serverKnown });
  const deviceSays = onboardingDecision({ stored });
  if (decision === 'none' && deviceSays === 'show') void markOnboardingSeen();
  // Another user saw them here: this one hasn't yet.
  if (decision === 'show' && deviceSays === 'none') void writeItem('onboarding', null);
  return decision;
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

/*
 * Inicio's "Configurar mi cuenta" (the header's help): unfold the
 * "Configura tu cuenta" card, which may mount only now (it was hidden), so
 * the request waits until a card takes it.
 */
const expandListeners = new Set<() => void>();
let pendingExpand = false;

export function requestChecklistExpand() {
  if (expandListeners.size === 0) pendingExpand = true;
  expandListeners.forEach((listener) => listener());
}

/** A card mounting takes a request made before it was there. */
export function takeChecklistExpand(): boolean {
  const taken = pendingExpand;
  pendingExpand = false;
  return taken;
}

export function useOnChecklistExpand(callback: () => void) {
  const latest = React.useRef(callback);
  React.useEffect(() => {
    latest.current = callback;
  });
  React.useEffect(() => {
    const listener = () => latest.current();
    expandListeners.add(listener);
    return () => {
      expandListeners.delete(listener);
    };
  }, []);
}
