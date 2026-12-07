import { Prisma } from '@finnit/database';
import { GraphQLError } from 'graphql';

import { ErrorCode } from '../../common/exceptions/graphql-error.exception';
import { text } from './handlers/shared';
import type { SyncOp, SyncOpResult } from './sync-op';

/** Codes that are a decision about the change itself: retrying won't help. */
const REJECT_CODES = new Set<string>([
  ErrorCode.VALIDATION_ERROR,
  ErrorCode.FORBIDDEN,
  ErrorCode.NOT_FOUND,
  ErrorCode.CONFLICT,
  ErrorCode.INSUFFICIENT_BALANCE,
  ErrorCode.INVALID_ACCOUNT_TYPE,
  ErrorCode.TRANSFER_SAME_ACCOUNT,
  ErrorCode.BUDGET_EXCEEDED,
  ErrorCode.GOAL_ALREADY_REACHED,
  ErrorCode.DEBT_OVERPAYMENT,
  ErrorCode.PRIVACY_LOCKED,
  'BAD_USER_INPUT',
]);

/**
 * REJECTED when the failure is a decision about the change itself (a
 * database refusal or a typed error retrying won't change); null otherwise.
 */
export function refusal(
  op: SyncOp,
  code: string,
  error: unknown,
): SyncOpResult | null {
  const prismaCode = knownPrismaCode(error);
  if (prismaCode) {
    return {
      opId: op.opId,
      status: 'REJECTED',
      code: prismaCode,
      message:
        error instanceof Error
          ? (error.message.split('\n').pop() ?? null)
          : null,
    };
  }
  if (REJECT_CODES.has(code)) {
    return {
      opId: op.opId,
      status: 'REJECTED',
      code,
      message: error instanceof Error ? error.message : null,
    };
  }
  return null;
}

export function errorCode(error: unknown): string {
  return error instanceof GraphQLError ? text(error.extensions.code ?? '') : '';
}

export const isCreate = (kind: string) =>
  kind === 'create' ||
  kind === 'restore' ||
  kind.startsWith('add') ||
  kind === 'recordPayment' ||
  kind === 'recordLenderPayment' ||
  kind === 'createPayment';

export function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** The duplicate is a row's primary key (the device's id), not another unique rule. */
export function primaryKeyViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  const fields = Array.isArray(target)
    ? target.map((field) => text(field))
    : [text(target ?? '')];
  return (
    fields.length === 1 && (fields[0] === 'id' || fields[0].endsWith('_pkey'))
  );
}

/** Database refusals that won't change by retrying: a duplicate, a missing row it needs. */
function knownPrismaCode(error: unknown): string | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (error.code === 'P2002') return ErrorCode.CONFLICT;
  if (error.code === 'P2003' || error.code === 'P2025')
    return ErrorCode.NOT_FOUND;
  return null;
}
