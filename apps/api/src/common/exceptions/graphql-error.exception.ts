import { GraphQLError } from 'graphql';

export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT = 'CONFLICT',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  INSUFFICIENT_BALANCE = 'INSUFFICIENT_BALANCE',
  INVALID_ACCOUNT_TYPE = 'INVALID_ACCOUNT_TYPE',
  TRANSFER_SAME_ACCOUNT = 'TRANSFER_SAME_ACCOUNT',
  BUDGET_EXCEEDED = 'BUDGET_EXCEEDED',
  GOAL_ALREADY_REACHED = 'GOAL_ALREADY_REACHED',
  DEBT_OVERPAYMENT = 'DEBT_OVERPAYMENT',
  PRIVACY_LOCKED = 'PRIVACY_LOCKED',
  TOO_MANY_REQUESTS = 'TOO_MANY_REQUESTS',
  /** The row changed since the version the caller saw (another device or tab). */
  STALE_VERSION = 'STALE_VERSION',
  /** The row was deleted (offline sync: a create or edit of something gone). */
  DELETED = 'DELETED',
  /**
   * A payment to a lender can't be split as asked: `extensions.reason` is
   * needsReceiver (money left: pick who receives it), receiverOverflow (the
   * receiver can't take it all: pick another one too), invalidReceiver or
   * invalidItem, nothingToReceive (moving a reopened payment's money: no
   * other open payment can take it); `extensions.leftover` is the money not
   * placed.
   */
  LENDER_PAYMENT_SPLIT = 'LENDER_PAYMENT_SPLIT',
  /**
   * A personal loan's payment with money on it is reopened with
   * reopenLenderPayment (its money moves to another payment), not
   * reopenRecurringPayment.
   */
  LENDER_REOPEN_REQUIRED = 'LENDER_REOPEN_REQUIRED',
  /**
   * The feature is not turned on for this user and client (feature flags:
   * admin panel → Configuración global → Funciones). `extensions.feature`
   * names it.
   */
  FEATURE_DISABLED = 'FEATURE_DISABLED',
  /** The advisor needs the user's consent first (acceptAdvisorConsent). */
  CONSENT_REQUIRED = 'CONSENT_REQUIRED',
}

export class FinnitGraphQLError extends GraphQLError {
  constructor(message: string, code: ErrorCode, originalError?: Error) {
    super(message, {
      extensions: {
        code,
        originalError: originalError?.message,
      },
    });
  }
}

export class ValidationError extends FinnitGraphQLError {
  constructor(message: string, originalError?: Error) {
    super(message, ErrorCode.VALIDATION_ERROR, originalError);
  }
}

export class UnauthorizedError extends FinnitGraphQLError {
  constructor(message = 'Unauthorized') {
    super(message, ErrorCode.UNAUTHORIZED);
  }
}

export class ForbiddenError extends FinnitGraphQLError {
  constructor(message = 'Forbidden') {
    super(message, ErrorCode.FORBIDDEN);
  }
}

export class NotFoundError extends FinnitGraphQLError {
  constructor(message = 'Resource not found') {
    super(message, ErrorCode.NOT_FOUND);
  }
}

export class ConflictError extends FinnitGraphQLError {
  constructor(message: string) {
    super(message, ErrorCode.CONFLICT);
  }
}

export class InternalError extends FinnitGraphQLError {
  constructor(message = 'Internal server error', originalError?: Error) {
    super(message, ErrorCode.INTERNAL_ERROR, originalError);
  }
}

export class InsufficientBalanceError extends FinnitGraphQLError {
  constructor(message = 'Insufficient balance') {
    super(message, ErrorCode.INSUFFICIENT_BALANCE);
  }
}

export class InvalidAccountTypeError extends FinnitGraphQLError {
  constructor(message = 'Invalid account type for this operation') {
    super(message, ErrorCode.INVALID_ACCOUNT_TYPE);
  }
}

export class TransferSameAccountError extends FinnitGraphQLError {
  constructor(message = 'Cannot transfer to the same account') {
    super(message, ErrorCode.TRANSFER_SAME_ACCOUNT);
  }
}

export class BudgetExceededError extends FinnitGraphQLError {
  constructor(message = 'Budget limit exceeded') {
    super(message, ErrorCode.BUDGET_EXCEEDED);
  }
}

export class GoalAlreadyReachedError extends FinnitGraphQLError {
  constructor(message = 'Goal has already been reached') {
    super(message, ErrorCode.GOAL_ALREADY_REACHED);
  }
}

export class DebtOverpaymentError extends FinnitGraphQLError {
  constructor(message = 'Payment amount exceeds remaining debt') {
    super(message, ErrorCode.DEBT_OVERPAYMENT);
  }
}
/** A payment to a lender that can't be split as asked (see ErrorCode.LENDER_PAYMENT_SPLIT). */
export class LenderPaymentSplitError extends GraphQLError {
  constructor(
    reason:
      | 'needsReceiver'
      | 'receiverOverflow'
      | 'invalidReceiver'
      | 'invalidItem'
      | 'nothingToReceive',
    leftover: number,
  ) {
    const messages = {
      nothingToReceive: `${leftover} can't be moved: no other open payment can take it`,
      needsReceiver: `${leftover} is left after the chosen payments: choose the payment that receives it`,
      receiverOverflow: `${leftover} is still left: the receiving payment can't take it all`,
      invalidReceiver:
        'The receiving payment must be an open one that is not among the chosen ones',
      invalidItem: 'A chosen payment is not open',
    };
    super(messages[reason], {
      extensions: {
        code: ErrorCode.LENDER_PAYMENT_SPLIT,
        reason,
        leftover,
      },
    });
  }
}

/** Why setting a password or (un)linking Google/Apple was refused. */
export type SignInMethodReason =
  | 'currentPasswordRequired'
  | 'currentPasswordInvalid'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'googleLinkedElsewhere'
  | 'googleUnverified'
  | 'appleLinkedElsewhere'
  | 'onlyWay'
  /** resetPassword: the link is unknown, expired, already used or the user is disabled. */
  | 'resetLinkInvalid';

/**
 * A sign-in method change refused: `extensions.code` is VALIDATION_ERROR and
 * `extensions.reason` says why (clients show their own text by reason).
 */
export class SignInMethodError extends ValidationError {
  constructor(
    readonly reason: SignInMethodReason,
    message: string,
  ) {
    super(message);
    (this.extensions as Record<string, unknown>).reason = reason;
  }
}

/**
 * Why linking a movement to a payment was refused (clients show their own
 * text by `extensions.reason`): the movement already pays something
 * (movementAlreadyLinked), the payment already has a movement
 * (paymentAlreadyLinked), or the purchase in installments already has its
 * charge, its installments' movements or its reversal (purchaseAlreadyLinked).
 */
export type LinkConflictReason =
  | 'movementAlreadyLinked'
  | 'paymentAlreadyLinked'
  | 'purchaseAlreadyLinked';

/** A link refused because one side is linked already (code CONFLICT + `extensions.reason`). */
export class LinkConflictError extends ConflictError {
  constructor(
    readonly reason: LinkConflictReason,
    message: string,
  ) {
    super(message);
    (this.extensions as Record<string, unknown>).reason = reason;
  }
}

/**
 * A card purchase in installments can't be put in the card's balance
 * (`cardBalance` / setCardPlanBalance): it has a purchase charge or a
 * reversal, isn't a card plan, is on a bank-connected card or already is in
 * the balance. Code VALIDATION_ERROR + `extensions.reason`
 * `cardPlanBalanceNotAllowed`.
 */
export class CardPlanBalanceError extends ValidationError {
  readonly reason = 'cardPlanBalanceNotAllowed';
  constructor(message: string) {
    super(message);
    (this.extensions as Record<string, unknown>).reason =
      'cardPlanBalanceNotAllowed';
  }
}

/** Reopen a personal loan's payment with reopenLenderPayment (see ErrorCode.LENDER_REOPEN_REQUIRED). */
export class LenderReopenRequiredError extends FinnitGraphQLError {
  constructor(
    message = 'Reopen this personal loan payment with reopenLenderPayment: its money moves to another payment',
  ) {
    super(message, ErrorCode.LENDER_REOPEN_REQUIRED);
  }
}

/** The privacy PIN must be entered (unlockPrivacy) before this. */
export class PrivacyLockedError extends FinnitGraphQLError {
  constructor(message = 'Enter your privacy PIN to continue') {
    super(message, ErrorCode.PRIVACY_LOCKED);
  }
}

/** Too many attempts from the same client or for the same account. */
export class TooManyRequestsError extends FinnitGraphQLError {
  constructor(message = 'Too many attempts. Try again in a few minutes.') {
    super(message, ErrorCode.TOO_MANY_REQUESTS);
  }
}

/**
 * The row changed after the version the caller edited: someone else (another
 * device, another tab) saved first. `extensions.currentVersion` says which
 * version is there now, so the caller can reload and decide.
 */
export class StaleVersionError extends GraphQLError {
  constructor(entity: string, id: string, currentVersion: number) {
    super(`${entity} changed since you opened it`, {
      extensions: { code: ErrorCode.STALE_VERSION, entity, id, currentVersion },
    });
  }
}

/** The row was deleted: it can't be edited, and its id can't be created again. */
export class DeletedRowError extends GraphQLError {
  constructor(entity: string, id: string) {
    super(`${entity} was deleted`, {
      extensions: { code: ErrorCode.DELETED, entity, id },
    });
  }
}

/** The feature flag `feature` is off for this user and client (see ErrorCode.FEATURE_DISABLED). */
export class FeatureDisabledError extends GraphQLError {
  constructor(feature: string) {
    super(`The feature "${feature}" is not available`, {
      extensions: { code: ErrorCode.FEATURE_DISABLED, feature },
    });
  }
}

/** The user hasn't accepted the advisor's terms yet (see ErrorCode.CONSENT_REQUIRED). */
export class ConsentRequiredError extends FinnitGraphQLError {
  constructor(message = 'Accept the advisor terms first') {
    super(message, ErrorCode.CONSENT_REQUIRED);
  }
}
