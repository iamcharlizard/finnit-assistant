import * as React from 'react';

import type { ReceiptStatus } from '@finnit/core/receipts/graphql';
import { SCREENSHOT_STATUS_QUERY, DISCARD_SCREENSHOT_MUTATION } from '@finnit/core/screenshots/graphql';

import { UploadError, uploadFile, type LocalFile } from '@/lib/files/upload';
import { useGql } from '@/lib/graphql/runner';
import { fileQueue, uploadProblem, type UploadProblem } from '@/lib/offline/file-queue';
import { offlineSync } from '@/lib/offline/sync-service';

const POLL_MS = 1_500;
const MAX_MS = 60_000;

export { SCREENSHOT_STATUS_QUERY };

/** Why there's nothing to review; keys under `screenshots.errors` / `screenshots.failed`. */
export type ScreenshotFailure =
  | 'uploadTooLarge'
  | 'uploadInvalid'
  | 'uploadFailed'
  | 'readFailed'
  | 'timeout'
  | 'discarded'
  | 'alreadyConfirmed';

export type ScreenshotReaderState =
  | { phase: 'idle' }
  | { phase: 'uploading' }
  | { phase: 'reading'; id: string }
  /** Read: open its review. */
  | { phase: 'ready'; id: string }
  /** Kept on the phone: read once back online (a notification follows). */
  | { phase: 'queued' }
  | { phase: 'failed'; reason: ScreenshotFailure; id: string | null };

function uploadFailure(error: unknown): ScreenshotFailure | 'network' {
  const status = error instanceof UploadError ? error.status : 0;
  if (status === 0) return 'network';
  if (status === 413) return 'uploadTooLarge';
  if (status === 400 || status === 415 || status === 422) return 'uploadInvalid';
  return 'uploadFailed';
}

const reading = (status: ReceiptStatus) => status === 'uploaded' || status === 'processing';

/**
 * Reading a screenshot of the bank's movement list: upload it, then ask for
 * its status every 1.5 s while the server reads it (up to a minute, then
 * "keep waiting"). Offline, or without a response, the file goes to the
 * offline queue instead.
 */
export function useScreenshotReader() {
  const gql = useGql();
  const [state, setState] = React.useState<ScreenshotReaderState>({ phase: 'idle' });
  // Bumped on reset/unmount: a poll of an older run stops.
  const run = React.useRef(0);
  React.useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const follow = React.useCallback(
    async (id: string, first: ReceiptStatus, mine: number) => {
      setState({ phase: 'reading', id });
      const started = Date.now();
      let status = first;
      while (reading(status)) {
        if (run.current !== mine) return;
        if (Date.now() - started > MAX_MS) {
          setState({ phase: 'failed', reason: 'timeout', id });
          return;
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
        try {
          status = (await gql<{ screenshotImport: { status: ReceiptStatus } }>(SCREENSHOT_STATUS_QUERY, { id })).screenshotImport.status;
        } catch {
          // A failed poll: try again next time.
        }
      }
      if (run.current !== mine) return;
      if (status === 'needs_review') setState({ phase: 'ready', id });
      else if (status === 'confirmed') setState({ phase: 'failed', reason: 'alreadyConfirmed', id });
      else if (status === 'discarded') setState({ phase: 'failed', reason: 'discarded', id });
      else setState({ phase: 'failed', reason: 'readFailed', id });
    },
    [gql],
  );

  const queue = React.useCallback(async (file: LocalFile, mine: number, problem: UploadProblem | null = null) => {
    try {
      await fileQueue.enqueue('screenshot', file, { problem });
      if (run.current === mine) setState({ phase: 'queued' });
    } catch {
      if (run.current === mine) setState({ phase: 'failed', reason: 'uploadFailed', id: null });
    }
  }, []);

  const read = React.useCallback(
    async (file: LocalFile) => {
      const mine = ++run.current;
      if (!offlineSync.getStatus().online) return queue(file, mine);
      setState({ phase: 'uploading' });
      let uploaded: { id: string; status: ReceiptStatus };
      try {
        uploaded = await uploadFile('/screenshots', file);
      } catch (e) {
        const reason = uploadFailure(e);
        if (reason === 'network') return queue(file, mine, uploadProblem(e));
        if (run.current === mine) setState({ phase: 'failed', reason, id: null });
        return;
      }
      if (run.current !== mine) return;
      await follow(uploaded.id, uploaded.status, mine);
    },
    [follow, queue],
  );

  /** After "timeout": another minute. */
  const keepWaiting = React.useCallback(() => {
    if (state.phase !== 'failed' || !state.id) return;
    void follow(state.id, 'processing', ++run.current);
  }, [state, follow]);

  /** Back to picking; a screenshot nobody will review is discarded quietly. */
  const reset = React.useCallback(() => {
    run.current += 1;
    const leftover =
      state.phase === 'reading' ||
      (state.phase === 'failed' && (state.reason === 'timeout' || state.reason === 'readFailed'))
        ? state.id
        : null;
    if (leftover) void gql(DISCARD_SCREENSHOT_MUTATION, { id: leftover }).catch(() => undefined);
    setState({ phase: 'idle' });
  }, [state, gql]);

  return { state, read, reset, keepWaiting };
}
