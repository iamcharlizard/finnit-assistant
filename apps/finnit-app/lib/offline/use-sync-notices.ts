import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { conflictKind } from '@finnit/core/offline/conflicts';
import type { Conflict, OutboxOp } from '@finnit/core/offline/types';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { useConflictLabel, useOpLabel } from '@/components/offline/use-op-labels';
import { fileQueue, type FileJob, type FileJobStatus } from './file-queue';
import { openSyncSheet } from './sync-sheet-bus';
import { offlineSync, type SyncStatus } from './sync-service';

/** What the user was already told about (or had when the copy opened). */
interface Seen {
  /** The user whose copy is open (null: none). */
  user: string | null;
  /** The baseline (what the copy had when it opened) is loaded. */
  ready: boolean;
  rejected: Set<string>;
  conflicts: Set<string>;
  files: Map<string, FileJobStatus>;
  /** The ids in the previous snapshot: an id that leaves it is forgotten. */
  lastRejected: Set<string>;
  lastConflicts: Set<string>;
  lastFiles: Set<string>;
}

function emptySeen(user: string | null): Seen {
  return {
    user,
    ready: false,
    rejected: new Set(),
    conflicts: new Set(),
    files: new Map(),
    lastRejected: new Set(),
    lastConflicts: new Set(),
    lastFiles: new Set(),
  };
}

/** Forgets the ids that were in the last snapshot and are gone now (shown again if they come back). */
function prune<T>(seen: Set<string> | Map<string, T>, last: Set<string>, now: Set<string>) {
  for (const id of last) if (!now.has(id)) seen.delete(id);
}

/**
 * Toasts for what happens to the offline copy while the app is open: changes
 * the server refused, conflicts with another device, files that failed to
 * upload and receipts/screenshots read after an offline upload. What the
 * copy already had when it opened (launch, sign-in) is not announced: the
 * header's badge shows it. Mounted once behind the session (`(app)/_layout`).
 */
export function useSyncNotices() {
  const t = useTranslations('offline');
  const labelText = useOpLabel();
  const conflictLabel = useConflictLabel();
  const router = useRouter();

  const rejectedNotice = (ops: OutboxOp[]) => {
    const first = ops[0]!;
    const code = first.errorCode ? (`errors.${first.errorCode}` as never) : null;
    // The server's own message is often English: a hint in the user's language instead.
    const reason = first.status === 'blocked' ? t('blocked') : code && t.has(code) ? t(code) : t('toasts.rejectedHint');
    toast.error(t('toasts.rejected', { count: ops.length }), {
      id: 'sync-rejected',
      description: `${labelText(first.label)} · ${reason}`,
      actions: [{ label: t('toasts.review'), onPress: openSyncSheet }],
    });
  };

  const conflictNotice = (conflict: Conflict, status: SyncStatus) => {
    const kind = conflictKind(conflict);
    const why = kind === 'deleted-there' ? t('deletedThere') : kind === 'deleted-here' ? t('deletedHere') : t('conflictHint');
    const label = conflictLabel([...status.held, ...status.pending, ...status.rejected], conflict);
    toast.warning(t('toasts.conflict'), {
      id: 'sync-conflict',
      description: `${label} · ${why}`,
      actions: [{ label: t('toasts.resolve'), onPress: openSyncSheet }],
    });
  };

  const fileName = (job: FileJob) => `${t(`files.kind.${job.kind}`)} · ${job.name}`;

  const failedNotice = (job: FileJob) => {
    toast.error(t('toasts.fileFailed'), {
      id: `file-failed-${job.id}`,
      description: `${fileName(job)}. ${t(`files.failed.${job.error ?? 'failed'}`)}`,
      actions: [
        { label: t('toasts.retry'), onPress: () => void fileQueue.retry(job.id) },
        { label: t('toasts.review'), onPress: openSyncSheet },
      ],
    });
  };

  const readyNotice = (job: FileJob) => {
    const resultId = job.resultId;
    if (!resultId || (job.kind !== 'receipt' && job.kind !== 'screenshot')) return;
    // Like the sync sheet's "Revisar": the receipt's draft or the screenshot's review.
    const review = () => {
      if (job.kind === 'receipt') router.push({ pathname: '/new-entry', params: { receipt: resultId } });
      else router.push({ pathname: '/screenshot/[id]', params: { id: resultId } });
    };
    toast.info(t('toasts.fileReady'), {
      id: `file-ready-${job.id}`,
      description: fileName(job),
      actions: [{ label: t('toasts.review'), onPress: review }],
    });
  };

  // The latest notices (labels follow the language), for the subscription below.
  const notices = React.useRef({ rejectedNotice, conflictNotice, failedNotice, readyNotice });
  React.useEffect(() => {
    notices.current = { rejectedNotice, conflictNotice, failedNotice, readyNotice };
  });

  React.useEffect(() => {
    let seen = emptySeen(null);

    const diff = () => {
      const status = offlineSync.getStatus();
      const jobs = fileQueue.list();
      const n = notices.current;

      const rejectedNow = new Set(status.rejected.map((op) => op.opId));
      prune(seen.rejected, seen.lastRejected, rejectedNow);
      const newRejected = status.rejected.filter((op) => !seen.rejected.has(op.opId));
      for (const op of newRejected) seen.rejected.add(op.opId);
      seen.lastRejected = rejectedNow;
      if (newRejected.length > 0) n.rejectedNotice(newRejected);

      const conflictsNow = new Set(status.conflicts.map((c) => c.opId));
      prune(seen.conflicts, seen.lastConflicts, conflictsNow);
      const newConflicts = status.conflicts.filter((c) => !seen.conflicts.has(c.opId));
      for (const c of newConflicts) seen.conflicts.add(c.opId);
      seen.lastConflicts = conflictsNow;
      if (newConflicts.length > 0) n.conflictNotice(newConflicts[0]!, status);

      const filesNow = new Set(jobs.map((job) => job.id));
      prune(seen.files, seen.lastFiles, filesNow);
      seen.lastFiles = filesNow;
      for (const job of jobs) {
        if (seen.files.get(job.id) === job.status) continue;
        seen.files.set(job.id, job.status);
        if (job.status === 'failed') n.failedNotice(job);
        else if (job.status === 'ready') n.readyNotice(job);
      }
    };

    const check = () => {
      const store = offlineSync.store;
      const user = store ? offlineSync.userId : null;
      if (user !== seen.user) {
        // Another copy (sign-in, another user, a restart): its leftovers are the baseline.
        const current = emptySeen(user);
        seen = current;
        if (!store || !user) return;
        void Promise.all([store.ops(['rejected', 'blocked']), store.conflicts(), store.fileJobs<FileJob>()])
          .then(([ops, conflicts, files]) => {
            for (const op of ops) current.rejected.add(op.opId);
            for (const conflict of conflicts) current.conflicts.add(conflict.opId);
            for (const job of files) current.files.set(job.id, job.status);
          })
          .catch(() => {
            // Without the copy's own list, what's on screen now is the baseline.
            for (const op of offlineSync.getStatus().rejected) current.rejected.add(op.opId);
            for (const conflict of offlineSync.getStatus().conflicts) current.conflicts.add(conflict.opId);
            for (const job of fileQueue.list()) current.files.set(job.id, job.status);
          })
          .finally(() => {
            if (seen !== current) return;
            current.ready = true;
            diff();
          });
        return;
      }
      if (seen.ready) diff();
    };

    const offStatus = offlineSync.subscribe(check);
    const offFiles = fileQueue.subscribe(check);
    check();
    return () => {
      offStatus();
      offFiles();
    };
  }, []);
}
