/**
 * Who sees the first-run onboarding (welcome slides + tour): everyone, once.
 * The server keeps `welcomeSeenAt` per user (`onboardingProgress`): once
 * its answer is known it decides, so a new user sees it on a phone where
 * someone else already did, and a user who saw it on another phone doesn't
 * see it again. Until then (offline before the first answer) the device's
 * stored version decides.
 */

/** Bump it when the tour changes enough to show it again to everyone. */
export const ONBOARDING_VERSION = 'v1';

/**
 * - `show`: open the welcome slides.
 * - `none`: this version was already seen on this device.
 */
export type OnboardingDecision = 'show' | 'none';

export function onboardingDecision({
  stored,
  welcomeSeenAt = null,
  serverKnown = false,
}: {
  /** What the device stored (`ONBOARDING_VERSION` once seen), or null. */
  stored: string | null;
  /**
   * The server's `onboardingProgress.welcomeSeenAt` (null: not seen, or
   * not known yet, e.g. offline before the first answer).
   */
  welcomeSeenAt?: string | null;
  /** The server's progress for this user was loaded: it alone decides. */
  serverKnown?: boolean;
}): OnboardingDecision {
  if (welcomeSeenAt) return 'none';
  if (serverKnown) return 'show';
  // An older version stored means a changed tour: show it again.
  return stored === ONBOARDING_VERSION ? 'none' : 'show';
}
