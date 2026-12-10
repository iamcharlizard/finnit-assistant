/**
 * Who sees the first-run onboarding (welcome slides + tour): everyone, once.
 * The device stores the version the user finished or skipped, and the
 * server keeps `welcomeSeenAt` per user (`onboardingProgress`): either one
 * is enough, so a user who saw it on another phone doesn't see it again.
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
}: {
  /** What the device stored (`ONBOARDING_VERSION` once seen), or null. */
  stored: string | null;
  /**
   * The server's `onboardingProgress.welcomeSeenAt` (null: not seen, or
   * not known yet, e.g. offline before the first answer).
   */
  welcomeSeenAt?: string | null;
}): OnboardingDecision {
  if (welcomeSeenAt) return 'none';
  // An older version stored means a changed tour: show it again.
  return stored === ONBOARDING_VERSION ? 'none' : 'show';
}
