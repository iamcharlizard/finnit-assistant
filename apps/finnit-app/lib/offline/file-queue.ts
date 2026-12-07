import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';

import { RECEIPT_STATUS_QUERY, type ReceiptStatus } from '@finnit/core/receipts/graphql';
import { SCREENSHOT_STATUS_QUERY } from '@finnit/core/screenshots/graphql';

import { UploadError, uploadFile, type LocalFile } from '@/lib/files/upload';
import type { SqliteStore } from './sqlite-store';

export type FileJobKind = 'receipt' | 'screenshot' | 'statement' | 'attachment';

/**
 * waiting: kept on the phone until it can upload; uploading; reading: the
 * server is reading it (receipts, screenshots); ready: read, waiting for
 * the user to review it; failed: the server refused it or couldn't read it.
 */
export type FileJobStatus = 'waiting' | 'uploading' | 'reading' | 'ready' | 'failed';

/** Why a file job failed; keys under `offline.files.failed`. */
export type FileJobFailure = 'tooLarge' | 'invalid' | 'notFound' | 'readFailed' | 'blocked' | 'failed';

export interface FileJob {
  /** Also the upload's Idempotency-Key (and an attachment's id). */
  id: string;
  kind: FileJobKind;
  /** The copy kept on the phone (deleted once uploaded). */
  uri: string;
  /** The copy is encrypted (AES-GCM, the offline copy's key); older ones weren't. */
  encrypted?: boolean;
  name: string;
  mimeType: string;
  /** Multipart fields (a statement's or screenshot's accountId). */
  fields: Record<string, string>;
  /** Attachments: the movement (maybe made offline). */
  transactionId: string | null;
  status: FileJobStatus;
  /** The server's import id, once uploaded. */
  resultId: string | null;
  error: FileJobFailure | null;
  attempts: number;
  /**
   * Why the last try failed while it waits again: the HTTP status (0: no
   * response) and, without a response, what the request said. Null: it
   * never failed (it waits for a connection) or it already went up.
   */
  problem?: UploadProblem | null;
  /** Not before this time (ISO): wait after a failed try (no signal, server error). */
  nextAttemptAt?: string | null;
  createdAt: string;
}

/** A failed upload try, kept to tell "no connection" from a server error. */
export interface UploadProblem {
  status: number;
  detail: string | null;
}

/** The problem of a failed upload. */
export function uploadProblem(error: unknown): UploadProblem {
  return error instanceof UploadError
    ? { status: error.status, detail: error.detail }
    : { status: 0, detail: error instanceof Error ? error.message : null };
}

type Runner = <T>(query: string, variables: Record<string, unknown>) => Promise<T>;

/** While the server reads a file, ask again this often. */
const READ_POLL_MS = 5_000;
/** Waits after failed tries: 5 s, 10 s, 20 s… up to 5 min. */
const backoffMs = (attempts: number) => Math.min(5_000 * 2 ** Math.max(0, attempts - 1), 300_000);

const PATHS: Record<Exclude<FileJobKind, 'attachment'>, '/receipts' | '/screenshots' | '/statements'> = {
  receipt: '/receipts',
  screenshot: '/screenshots',
  statement: '/statements',
};

/** Each offline copy's queued files, apart (they go with the copy: a user, per API). */
function folder(copyId: string): Directory {
  const dir = new Directory(Paths.document, 'offline-files', copyId);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** A copy's queued files (deleting a copy takes them). */
export function deleteQueuedFiles(copyId: string): void {
  try {
    const dir = new Directory(Paths.document, 'offline-files', copyId);
    if (dir.exists) dir.delete();
  } catch {
    // Already gone.
  }
}

/** ".pdf", ".png"… for the readable copy an upload sends. */
function extensionOfName(name: string, mimeType: string): string {
  return `.${extensionOf({ uri: '', name, mimeType })}`;
}

function extensionOf(file: LocalFile): string {
  const fromName = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1];
  if (fromName) return fromName.toLowerCase();
  return file.mimeType === 'application/pdf' ? 'pdf' : file.mimeType === 'image/png' ? 'png' : 'jpg';
}

function failure(error: unknown): { retry: boolean; reason: FileJobFailure } {
  const status = error instanceof UploadError ? error.status : 0;
  if (status === 0 || status === 401 || status >= 500 || status === 429) return { retry: true, reason: 'failed' };
  if (status === 413) return { retry: false, reason: 'tooLarge' };
  if (status === 404) return { retry: false, reason: 'notFound' };
  if (status === 400 || status === 415 || status === 422) return { retry: false, reason: 'invalid' };
  return { retry: false, reason: 'failed' };
}

/**
 * Files picked while offline (or whose upload failed for lack of signal):
 * a copy is kept on the phone and uploaded when the connection comes back,
 * with an Idempotency-Key so a retry never makes a second import. Receipts
 * and screenshots are then followed while the server reads them, and wait
 * as "ready" until the user reviews them.
 */
class FileQueue {
  private store: SqliteStore | null = null;
  private run: Runner | null = null;
  private jobs: FileJob[] = [];
  private listeners = new Set<(jobs: FileJob[]) => void>();
  private running: Promise<void> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  /** Whether a change waits for this movement (made offline, not on the server yet). */
  private waitsFor: (transactionId: string) => Promise<'pending' | 'refused' | 'ready'> = async () => 'ready';
  private online: () => boolean = () => false;
  /** Jobs discarded while their upload was running: never saved back. */
  private discarded = new Set<string>();
  private copyId: string | null = null;
  /** The copies' key (the offline copy's, 256 bits). */
  private key: AESEncryptionKey | null = null;
  private stopWatching: (() => void) | null = null;

  async attach(
    store: SqliteStore,
    run: Runner,
    waitsFor: (transactionId: string) => Promise<'pending' | 'refused' | 'ready'>,
    online: () => boolean,
    owner: { copyId: string; keyHex: string },
  ): Promise<void> {
    this.store = store;
    this.run = run;
    this.waitsFor = waitsFor;
    this.online = online;
    this.copyId = owner.copyId;
    this.key = await AESEncryptionKey.import(owner.keyHex, 'hex');
    const jobs = await store.fileJobs<FileJob>();
    for (const job of jobs) {
      // An upload cut short (the app was closed) starts over.
      if (job.status === 'uploading') await store.putFileJob({ ...job, status: 'waiting' } as FileJob);
      // A copy kept before copies were encrypted: encrypted now.
      if (!job.encrypted && new File(job.uri).exists) {
        const sealed = await this.seal(new File(job.uri), job.id);
        new File(job.uri).delete();
        await store.putFileJob({ ...job, uri: sealed.uri, encrypted: true } as FileJob);
      }
    }
    this.removeStrays(new Set((await store.fileJobs<FileJob>()).map((j) => j.uri)));
    // Reading a file is followed only while the app is open.
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void this.process();
    });
    this.stopWatching = () => app.remove();
    await this.reload();
  }

  /** Copies no job refers to (left by a job removed while its copy wasn't). */
  private removeStrays(kept: Set<string>): void {
    if (!this.copyId) return;
    try {
      for (const entry of folder(this.copyId).list()) {
        if (entry instanceof File && !kept.has(entry.uri)) entry.delete();
      }
    } catch {
      // Nothing to clean.
    }
  }

  /** The file encrypted into this user's folder. */
  private async seal(source: File, id: string): Promise<File> {
    const sealed = await aesEncryptAsync(await source.bytes(), this.key!);
    const copy = new File(folder(this.copyId!), `${id}.bin`);
    await copy.write(await sealed.combined());
    return copy;
  }

  /** A readable copy for the upload, in the cache (deleted right after). */
  private async open(job: FileJob): Promise<File> {
    if (!job.encrypted) return new File(job.uri);
    const sealed = AESSealedData.fromCombined(await new File(job.uri).bytes());
    const plain = await aesDecryptAsync(sealed, this.key!);
    const out = new File(Paths.cache, `upload-${job.id}${extensionOfName(job.name, job.mimeType)}`);
    await out.write(plain);
    return out;
  }

  setRunner(run: Runner | null): void {
    this.run = run;
  }

  detach(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.stopWatching?.();
    this.stopWatching = null;
    this.key = null;
    this.copyId = null;
    this.store = null;
    this.run = null;
    this.jobs = [];
    this.emit();
  }

  list(): FileJob[] {
    return this.jobs;
  }

  subscribe(listener: (jobs: FileJob[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Keeps a copy of the file and queues its upload. */
  async enqueue(
    kind: FileJobKind,
    file: LocalFile,
    {
      fields = {},
      transactionId = null,
      problem = null,
    }: {
      fields?: Record<string, string>;
      transactionId?: string | null;
      /** The direct upload just failed this way (queued for lack of a response). */
      problem?: UploadProblem | null;
    } = {},
  ): Promise<FileJob> {
    if (!this.store) throw new Error('OFFLINE_STORE_CLOSED');
    if (!this.key || !this.copyId) throw new Error('OFFLINE_STORE_CLOSED');
    const id = Crypto.randomUUID();
    // Kept encrypted: receipts and bank statements say a lot.
    const copy = await this.seal(new File(file.uri), id);
    const job: FileJob = {
      id,
      kind,
      uri: copy.uri,
      encrypted: true,
      name: file.name,
      mimeType: file.mimeType,
      fields,
      transactionId,
      status: 'waiting',
      resultId: null,
      error: null,
      problem,
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    await this.save(job);
    if (this.online()) void this.process();
    return job;
  }

  /** Uploads what waits and follows what the server is reading. */
  process(): Promise<void> {
    if (!this.store || !this.run) return Promise.resolve();
    if (this.running) return this.running;
    this.running = (async () => {
      try {
        const now = new Date().toISOString();
        for (const job of [...this.jobs]) {
          if (job.status === 'waiting' && (!job.nextAttemptAt || job.nextAttemptAt <= now)) await this.upload(job);
          else if (job.status === 'reading') await this.follow(job);
        }
      } finally {
        this.running = null;
        this.schedulePoll();
      }
    })();
    return this.running;
  }

  /** Tries a failed job again. */
  async retry(id: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === id);
    if (!job) return;
    await this.save({ ...job, status: job.resultId ? 'reading' : 'waiting', error: null, nextAttemptAt: null });
    void this.process();
  }

  /** Forgets a job (and its copy on the phone). */
  async discard(id: string): Promise<void> {
    const job = this.jobs.find((j) => j.id === id);
    if (!job || !this.store) return;
    // Mid-upload: the upload finishes and then forgets it.
    this.discarded.add(id);
    if (job.status === 'uploading') return;
    this.deleteCopy(job);
    await this.store.removeFileJob(id);
    await this.reload();
  }

  /** The import was confirmed or discarded in its review: nothing left to do. */
  async reviewed(resultId: string): Promise<void> {
    const job = this.jobs.find((j) => j.resultId === resultId);
    if (job) await this.discard(job.id);
  }

  private async upload(job: FileJob): Promise<void> {
    if (job.kind === 'attachment' && job.transactionId) {
      const state = await this.waitsFor(job.transactionId);
      if (state === 'pending') return;
      if (state === 'refused') {
        await this.save({ ...job, status: 'failed', error: 'blocked' });
        return;
      }
    }
    await this.save({ ...job, status: 'uploading' });
    const path = job.kind === 'attachment' ? (`/transactions/${job.transactionId}/attachments` as const) : PATHS[job.kind];
    let readable: File | null = null;
    try {
      readable = await this.open(job);
      const result = await uploadFile<{ id: string; status?: string }>(
        path,
        { uri: readable.uri, name: job.name, mimeType: job.mimeType },
        job.fields,
        { 'Idempotency-Key': job.id, 'X-Finnit-Queued': '1' },
      );
      this.dropReadable(job, readable);
      this.deleteCopy(job);
      // Statements and attachments show on their screens from now on (and
      // a job discarded meanwhile is done too).
      if (job.kind === 'statement' || job.kind === 'attachment' || this.discarded.has(job.id)) {
        await this.store!.removeFileJob(job.id);
        await this.reload();
        return;
      }
      await this.save({ ...job, status: 'reading', resultId: result.id, problem: null, attempts: job.attempts + 1 });
    } catch (error) {
      if (readable) this.dropReadable(job, readable);
      const { retry, reason } = failure(error);
      if (this.discarded.has(job.id)) {
        this.deleteCopy(job);
        await this.store!.removeFileJob(job.id);
        await this.reload();
        return;
      }
      const attempts = job.attempts + 1;
      await this.save({
        ...job,
        status: retry ? 'waiting' : 'failed',
        error: retry ? null : reason,
        problem: uploadProblem(error),
        attempts,
        nextAttemptAt: retry ? new Date(Date.now() + backoffMs(attempts)).toISOString() : null,
      });
    }
  }

  private async follow(job: FileJob): Promise<void> {
    if (!job.resultId || !this.run) return;
    let status: ReceiptStatus;
    try {
      status =
        job.kind === 'receipt'
          ? (await this.run<{ receiptImport: { status: ReceiptStatus } }>(RECEIPT_STATUS_QUERY, { id: job.resultId })).receiptImport.status
          : (await this.run<{ screenshotImport: { status: ReceiptStatus } }>(SCREENSHOT_STATUS_QUERY, { id: job.resultId })).screenshotImport.status;
    } catch {
      return;
    }
    if (status === 'needs_review') await this.save({ ...job, status: 'ready' });
    else if (status === 'failed') await this.save({ ...job, status: 'failed', error: 'readFailed' });
    else if (status === 'confirmed' || status === 'discarded') await this.discard(job.id);
  }

  private schedulePoll(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
    // Only online and with the app open: asking with no signal, or in the
    // background, only spends battery (it goes on when the app comes back).
    if (!this.online() || AppState.currentState !== 'active') return;
    if (this.jobs.some((j) => j.status === 'reading')) {
      this.pollTimer = setTimeout(() => void this.process(), READ_POLL_MS);
      return;
    }
    // A retry that waits for its time: come back then (while online).
    const next = this.jobs
      .filter((j) => j.status === 'waiting' && j.nextAttemptAt)
      .map((j) => new Date(j.nextAttemptAt!).getTime())
      .sort((a, b) => a - b)[0];
    if (next !== undefined && this.online()) {
      this.pollTimer = setTimeout(() => void this.process(), Math.max(1_000, next - Date.now()));
    }
  }

  /** The decrypted copy made for an upload. */
  private dropReadable(job: FileJob, readable: File): void {
    if (!job.encrypted) return;
    try {
      if (readable.exists) readable.delete();
    } catch {
      // Already gone.
    }
  }

  private deleteCopy(job: FileJob): void {
    try {
      const copy = new File(job.uri);
      if (copy.exists) copy.delete();
    } catch {
      // Already gone.
    }
  }

  private async save(job: FileJob): Promise<void> {
    if (!this.store || this.discarded.has(job.id)) return;
    await this.store.putFileJob(job);
    await this.reload();
  }

  private async reload(): Promise<void> {
    this.jobs = this.store ? await this.store.fileJobs<FileJob>() : [];
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.jobs);
  }
}

export const fileQueue = new FileQueue();
