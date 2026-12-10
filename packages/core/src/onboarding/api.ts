/**
 * Onboarding progress mutations (run with the app's GraphQL runner). Each
 * returns the progress as the server keeps it now; all are idempotent, so
 * marks queued offline can be sent again safely.
 */
import type { GqlRunner } from '../graphql/request';
import { progressOf, type OnboardingProgress } from './checklist';
import type { GuideKey } from './guides';
import {
  MARK_ONBOARDING_GUIDE_MUTATION,
  MARK_ONBOARDING_WELCOME_SEEN_MUTATION,
  ONBOARDING_PROGRESS_QUERY,
  SET_ONBOARDING_CHECKLIST_HIDDEN_MUTATION,
} from './request';

/** `seen`: read it or did it; `skipped`: "No tengo deudas" / "Lo haré después"; `reset`: undo either. */
export type OnboardingGuideState = 'seen' | 'skipped' | 'reset';

type RawProgress = Parameters<typeof progressOf>[0];

export async function loadOnboardingProgress(
  run: GqlRunner,
): Promise<OnboardingProgress> {
  const data = await run<{ onboardingProgress: RawProgress }>(
    ONBOARDING_PROGRESS_QUERY,
  );
  return progressOf(data.onboardingProgress);
}

export async function markOnboardingGuide(
  guide: GuideKey,
  state: OnboardingGuideState,
  run: GqlRunner,
): Promise<OnboardingProgress> {
  const data = await run<{ markOnboardingGuide: RawProgress }>(
    MARK_ONBOARDING_GUIDE_MUTATION,
    { guide, state },
  );
  return progressOf(data.markOnboardingGuide);
}

export async function setOnboardingChecklistHidden(
  hidden: boolean,
  run: GqlRunner,
): Promise<OnboardingProgress> {
  const data = await run<{ setOnboardingChecklistHidden: RawProgress }>(
    SET_ONBOARDING_CHECKLIST_HIDDEN_MUTATION,
    { hidden },
  );
  return progressOf(data.setOnboardingChecklistHidden);
}

export async function markOnboardingWelcomeSeen(
  run: GqlRunner,
): Promise<OnboardingProgress> {
  const data = await run<{ markOnboardingWelcomeSeen: RawProgress }>(
    MARK_ONBOARDING_WELCOME_SEEN_MUTATION,
  );
  return progressOf(data.markOnboardingWelcomeSeen);
}

/**
 * The progress with a mark applied, for showing it at once (and offline)
 * before the server answers.
 */
export function withGuideMark(
  progress: OnboardingProgress,
  guide: GuideKey,
  state: OnboardingGuideState,
): OnboardingProgress {
  const without = (list: GuideKey[]) => list.filter((g) => g !== guide);
  if (state === 'reset') {
    return {
      ...progress,
      guidesSeen: without(progress.guidesSeen),
      guidesSkipped: without(progress.guidesSkipped),
    };
  }
  const list = state === 'seen' ? 'guidesSeen' : 'guidesSkipped';
  return {
    ...progress,
    [list]: [...without(progress[list]), guide],
  };
}
