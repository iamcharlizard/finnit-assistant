import { AppState } from 'react-native';

import { clearSession, readItem, writeItem } from '@/lib/session/storage';
import { clearWidget } from '@/lib/widget/sync';
import { deleteAllCopies } from './sync-service';

/**
 * `pnpm app:install` → "Reset local data": the build carries a mark (the
 * install's time, `EXPO_PUBLIC_RESET_LOCAL_DATA`). The first time the app is
 * opened with a new mark it deletes every offline copy and queued file on
 * the phone and ends the session, once: later starts of that build, and
 * builds without a mark, leave everything as it is.
 */
const MARK = process.env.EXPO_PUBLIC_RESET_LOCAL_DATA || null;

/** This build asked for a reset that hasn't run yet: its session and copies must not be used. */
export function localResetPending(): boolean {
  return MARK !== null && readItem('resetLocalData') !== MARK;
}

let running: Promise<void> | null = null;

/**
 * Runs the reset when this build asks for one, once (the same promise for
 * every caller). Only when the user opens the app, not when the system wakes
 * it in the background.
 */
export function resetLocalDataIfAsked(): Promise<void> {
  if (running) return running;
  if (!localResetPending() || AppState.currentState === 'background') return Promise.resolve();
  running = (async () => {
    await deleteAllCopies();
    await clearSession();
    await writeItem('lastUser', null);
    await writeItem('cachedMe', null);
    // Like a fresh install: the welcome, its progress and the push prompt again.
    await writeItem('onboarding', null);
    await writeItem('onboardingProgress', null);
    await writeItem('pushPrompted', null);
    clearWidget();
    await writeItem('resetLocalData', MARK);
  })().catch((error: unknown) => {
    if (__DEV__) console.warn('[offline] local data reset failed', error);
  });
  return running;
}
