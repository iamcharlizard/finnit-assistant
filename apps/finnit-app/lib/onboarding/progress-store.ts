import * as React from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';

import {
  loadOnboardingProgress,
  markOnboardingGuide,
  markOnboardingWelcomeSeen,
  setOnboardingChecklistHidden,
  withGuideMark,
  type OnboardingGuideState,
} from '@finnit/core/onboarding/api';
import { EMPTY_PROGRESS, type OnboardingProgress } from '@finnit/core/onboarding/checklist';
import type { GuideKey } from '@finnit/core/onboarding/guides';
import { GraphqlRequestError, NETWORK_ERROR, type GqlRunner } from '@finnit/core/graphql/request';

import { useAuth } from '@/contexts/AuthContext';
import { useGql } from '@/lib/graphql/runner';
import { readItem, writeItem } from '@/lib/session/storage';

/** A change to the progress, kept until the API took it (all of them are idempotent). */
export type OnboardingMark =
  | { kind: 'guide'; guide: GuideKey; state: OnboardingGuideState }
  | { kind: 'hidden'; hidden: boolean }
  | { kind: 'welcome' };

interface Saved {
  userId: string;
  /** The last progress known (the server's, with the queued marks applied); null: never loaded. */
  progress: OnboardingProgress | null;
  queue: OnboardingMark[];
}

let current: Saved | null = null;
const listeners = new Set<() => void>();

function isMark(value: unknown): value is OnboardingMark {
  const kind = (value as { kind?: unknown } | null)?.kind;
  return kind === 'guide' || kind === 'hidden' || kind === 'welcome';
}

/** This user's saved state (from memory, else the device's storage). */
function stateOf(userId: string): Saved {
  if (current?.userId === userId) return current;
  let next: Saved = { userId, progress: null, queue: [] };
  try {
    const saved = JSON.parse(readItem('onboardingProgress') ?? 'null') as Partial<Saved> | null;
    if (saved?.userId === userId) {
      next = {
        userId,
        progress: saved.progress ? { ...EMPTY_PROGRESS, ...saved.progress } : null,
        queue: Array.isArray(saved.queue) ? saved.queue.filter(isMark) : [],
      };
    }
  } catch {
    // Unreadable: start empty, the API's answer replaces it.
  }
  current = next;
  return next;
}

function save(next: Saved) {
  // Another user signed in meanwhile: drop what was meant for the last one.
  if (current && current.userId !== next.userId) return;
  current = next;
  listeners.forEach((listener) => listener());
  void writeItem('onboardingProgress', JSON.stringify(next));
}

/** The progress with a mark applied (what the server will answer once it takes it). */
function applyMark(progress: OnboardingProgress, mark: OnboardingMark): OnboardingProgress {
  switch (mark.kind) {
    case 'guide':
      return withGuideMark(progress, mark.guide, mark.state);
    case 'hidden':
      return { ...progress, checklistHiddenAt: mark.hidden ? new Date().toISOString() : null };
    case 'welcome':
      return { ...progress, welcomeSeenAt: progress.welcomeSeenAt ?? new Date().toISOString() };
  }
}

function send(mark: OnboardingMark, run: GqlRunner): Promise<OnboardingProgress> {
  switch (mark.kind) {
    case 'guide':
      return markOnboardingGuide(mark.guide, mark.state, run);
    case 'hidden':
      return setOnboardingChecklistHidden(mark.hidden, run);
    case 'welcome':
      return markOnboardingWelcomeSeen(run);
  }
}

const isNetworkError = (error: unknown) =>
  !(error instanceof GraphqlRequestError) || error.code === NETWORK_ERROR;

/** Shown at once (also offline), then sent. */
function enqueue(userId: string, mark: OnboardingMark) {
  const state = stateOf(userId);
  save({
    ...state,
    progress: applyMark(state.progress ?? EMPTY_PROGRESS, mark),
    queue: [...state.queue, mark],
  });
}

let flushing: Promise<boolean> | null = null;

/** Sends the queued marks in order; false when the connection failed (they wait for the next try). */
function flush(userId: string, run: GqlRunner): Promise<boolean> {
  flushing ??= (async () => {
    for (;;) {
      const mark = stateOf(userId).queue[0];
      if (!mark) return true;
      let answer: OnboardingProgress | null = null;
      try {
        answer = await send(mark, run);
      } catch (error) {
        if (isNetworkError(error)) return false;
        // Refused (e.g. an API without it yet): dropped, the next load corrects the view.
      }
      const now = stateOf(userId);
      const rest = now.queue.slice(1);
      save({ ...now, queue: rest, progress: answer ? rest.reduce(applyMark, answer) : now.progress });
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Sends what waits, then loads the server's progress (kept for offline starts). */
async function refresh(userId: string, run: GqlRunner): Promise<void> {
  if (!(await flush(userId, run))) return;
  try {
    const progress = await loadOnboardingProgress(run);
    const now = stateOf(userId);
    save({ ...now, progress: now.queue.reduce(applyMark, progress) });
  } catch {
    // Offline or refused: the last known progress stays.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * "Configura tu cuenta"'s progress for the signed-in user: the last one
 * known (saved on the device, so it shows offline) with the marks not sent
 * yet applied. `mark` shows a change at once and sends it when it can.
 */
export function useOnboardingProgress() {
  const { user } = useAuth();
  const userId = user?.id;
  const run = useGql();
  const state = React.useSyncExternalStore(subscribe, () => (userId ? stateOf(userId) : null));

  const mark = React.useCallback(
    (next: OnboardingMark) => {
      if (!userId) return;
      enqueue(userId, next);
      void flush(userId, run);
    },
    [userId, run],
  );
  const reload = React.useCallback(() => (userId ? refresh(userId, run) : Promise.resolve()), [userId, run]);

  return {
    /** Null until the server answered once for this user (on this device). */
    progress: state?.progress ?? null,
    mark,
    reload,
  };
}

/**
 * Mounted once inside the session: loads the progress, and sends the marks
 * made offline when the connection comes back or the app returns to the
 * foreground.
 */
export function useOnboardingProgressSync() {
  const { user } = useAuth();
  const userId = user?.id;
  const run = useGql();
  React.useEffect(() => {
    if (!userId) return;
    void refresh(userId, run);
    let online = true;
    const net = NetInfo.addEventListener((state) => {
      const now = Boolean(state.isConnected) && state.isInternetReachable !== false;
      if (now && !online) void refresh(userId, run);
      online = now;
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh(userId, run);
    });
    return () => {
      net();
      app.remove();
    };
  }, [userId, run]);
}
