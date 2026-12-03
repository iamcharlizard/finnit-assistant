import type { SyncRowOut } from './sync-changes.service';

/** One change a device made offline, in the order it made them. */
export interface SyncOp {
  opId: string;
  entity: string;
  /** create | update | delete | a command name (e.g. setAlias). */
  kind: string;
  entityId?: string | null;
  args?: Record<string, unknown> | null;
  /** The version the device edited (updates, deletes, commands). */
  baseVersion?: number | null;
  /** The row as the device last had it from the server (decides real conflicts). */
  baseValues?: Record<string, unknown> | null;
  clientWrittenAt: Date;
}

export type SyncOpStatus = 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'RETRY';

export interface SyncOpResult {
  opId: string;
  status: SyncOpStatus;
  /** REJECTED: why (INSUFFICIENT_BALANCE, VALIDATION_ERROR, NOT_FOUND…). */
  code?: string | null;
  message?: string | null;
  /** CONFLICT: the row as it is on the server now (null when deleted). */
  serverRow?: SyncRowOut | null;
  deleted?: boolean | null;
  /** APPLIED: the server's id of the row, when it isn't the device's (an existing contact, a restored row). */
  realId?: string | null;
  /** APPLIED: the row's version after the change. */
  version?: number | null;
  /** APPLIED: the version the device made it on (recorded to recognize its own later edits). */
  baseVersion?: number | null;
}

/** Prefix of the ids devices give scheduled payments the server hadn't generated. */
export const VIRTUAL_ID = 'v~';
