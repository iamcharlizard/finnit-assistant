import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  S3StorageService,
  type StoredObject,
} from '../storage/s3-storage.service';
import { detectFileType, safeFileName } from '../storage/file-type.util';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_TRANSACTION = 10;
const SIMILAR_AMOUNT_TOLERANCE = 0.01;
const SIMILAR_DAYS_WINDOW = 3;
const SIMILAR_MAX_RESULTS = 5;
const MAX_CATEGORY_DEPTH = 5;
const toCents = (value: number) => Math.round(value * 100) / 100;
/** What the user may change on a bank or statement movement. */
const USER_EDITABLE_ON_IMPORTED = new Set<string>([
  'categoryId',
  'inProcess',
  'notes',
]);
import { PrismaService } from '../../services/prisma.service';
import {
  DIRECTION_SELECT,
  directionBlockOf,
  oppositeOf,
  turnMovement,
  type DirectionBlock,
} from '../../common/utils/direction.util';
import {
  ChangeDirectionInput,
  ChangeDirectionResult,
} from './dto/change-direction.dto';
import {
  CreateTransactionInput,
  UpdateTransactionInput,
  TransactionsArgs,
  TransactionFilters,
  SimilarTransactionsArgs,
  TransactionStatus,
} from './dto/transaction.dto';
import {
  CANCELLABLE_SELECT,
  cancelBlockOf,
  cancelMovement,
  restoreMovement,
} from '../../common/utils/cancel-movement.util';
import {
  checkCancellation,
  type CancellationCheckResult,
} from './cancellation';
import { DEBIT_KINDS } from '../statements/parsing/parsed-statement';
import {
  TransactionLoanPayment,
  TransactionLoanPaymentItem,
  TransactionRecurringPayment,
  TransferCounterpart,
} from './dto/transaction-links.dto';
import { LenderItemKind } from '../debts/dto/debt.dto';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import { PaginationUtil, pageSize } from '../../common/utils/pagination.util';
import { addDays, toLocalDateOnly } from '../../common/utils/local-date.util';
import {
  CategorySource,
  Prisma,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import {
  appliedEffect,
  defaultEffect,
  effectOf,
  moveBalance,
  withAmount,
  notCounted,
} from '../../common/utils/balance-effect.util';
import { loadCategoryI18n } from '../categories/category-names';
import type { AppLocale } from '../translation/locale';
import { TransactionSpending } from './dto/transaction-spending.dto';
import { Attachment } from '../../common/types/models/attachment.model';
import {
  Transaction,
  TransactionConnection,
} from '../../common/types/models/transaction.model';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import {
  MerchantRulesService,
  ruleText,
} from '../categorization/merchant-rules.service';
import {
  MAX_ALIAS_NAME_LENGTH,
  TransactionAliasInput,
} from '../categorization/dto/merchant-alias.dto';
import {
  TRANSACTION_PRESENTATION_INCLUDE,
  mapAttachment,
  mapTransaction,
} from './transaction.mapper';
import {
  countedInTotalsWhere,
  visibleCategoryWhere,
} from '../categories/category-scope';
import { categorizableWhere } from '../categorization/categorizable';
import {
  DISSOLVE_SIDE_SELECT,
  dissolveTransfer,
  keptWhenDissolved,
  transferOfMovement,
} from '../transfers/transfer-dissolve';
import { removeMovement } from '../../common/utils/remove-movement.util';
import {
  claimClientId,
  clientStamp,
  expectVersion,
  withClientId,
  type SyncWrite,
} from '../../common/sync/versioning';

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: S3StorageService,
    private readonly aliases: MerchantAliasesService,
    private readonly rules: MerchantRulesService,
  ) {}

  /**
   * `options.within` runs inside the same database transaction, after the
   * movement is inserted (e.g. a confirmed receipt attaches its photo), so
   * both are saved or neither is.
   */
  async create(
    userId: string,
    input: CreateTransactionInput,
    options: {
      source?: TransactionSource;
      /** Chosen by the device (offline): a retried create returns the same row. */
      id?: string;
      /** When the device wrote it (offline sync audit). */
      clientWrittenAt?: Date;
      within?: (
        tx: Prisma.TransactionClient,
        created: Prisma.TransactionGetPayload<Record<string, never>>,
      ) => Promise<void>;
    } = {},
  ): Promise<Transaction> {
    // A device sends the same create again after a dropped answer: the row
    // it made is the answer (no second movement, no second balance move).
    if (
      (await claimClientId(this.prisma, 'Transaction', options.id, userId)) ===
      'exists'
    ) {
      const existing = await this.prisma.transaction.findUniqueOrThrow({
        where: { id: options.id },
      });
      return this.reload(existing);
    }

    // Validate account belongs to user
    const account = await this.prisma.account.findFirst({
      where: { id: input.accountId, userId },
    });

    if (!account) {
      throw new NotFoundError('Account not found');
    }

    // The user's category, else a merchant rule, else the frequency guess.
    const { categoryId, categorySource } = input.categoryId
      ? { categoryId: input.categoryId, categorySource: CategorySource.manual }
      : await this.autoCategory(userId, input);

    // Validate category belongs to user (if provided)
    if (categoryId) {
      const category = await this.prisma.category.findFirst({
        where: {
          id: categoryId,
          ...visibleCategoryWhere(userId),
        },
      });

      if (!category) {
        throw new NotFoundError('Category not found');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      // Create transaction
      const transaction = await tx.transaction.create({
        data: {
          ...withClientId(options.id),
          ...clientStamp(options.clientWrittenAt),
          userId,
          accountId: input.accountId,
          categoryId,
          categorySource,
          type: input.type,
          amount: input.amount,
          balanceEffect: defaultEffect(input.type, input.amount),
          currency: input.currency,
          txnDate: toLocalDateOnly(input.txnDate),
          description: input.description,
          merchantName: input.merchantName,
          isPending: input.isPending || false,
          source: options.source ?? TransactionSource.manual,
        },
      });

      // The balance only reflects confirmed movements.
      await moveBalance(
        tx,
        input.accountId,
        appliedEffect(
          defaultEffect(input.type, input.amount),
          transaction.isPending,
        ),
      );

      await options.within?.(tx, transaction);
      return transaction;
    });

    await this.aliases.applyTo(userId, [created.id]);
    return this.reload(created);
  }

  async findMany(
    userId: string,
    args: TransactionsArgs,
  ): Promise<TransactionConnection> {
    const where: Prisma.TransactionWhereInput = { userId };

    if (args.filters) {
      await this.applyFilters(userId, where, args.filters);
    }

    // Keyset pagination in the list's order (newest first, id breaks ties),
    // so pages never skip or repeat rows. One extra row tells whether more
    // remain in the direction of travel.
    const limit = pageSize(args.first || args.last);
    const backward = !args.first && !args.after && Boolean(args.before);
    const cursorId = args.after ?? args.before;

    const rows = await this.prisma.transaction.findMany({
      where,
      orderBy: [{ txnDate: 'desc' }, { id: 'desc' }],
      take: backward ? -(limit + 1) : limit + 1,
      ...(cursorId && {
        cursor: { id: PaginationUtil.decodeCursor(cursorId) },
        skip: 1,
      }),
      include: {
        account: true,
        category: true,
        attachments: true,
        ...TRANSACTION_PRESENTATION_INCLUDE,
      },
    });

    const hasMore = rows.length > limit;
    const transactions = backward
      ? rows.slice(hasMore ? 1 : 0)
      : rows.slice(0, limit);
    const totalCount = await this.prisma.transaction.count({ where });

    const connection = PaginationUtil.createConnection(
      transactions.map((transaction) => mapTransaction(transaction)),
      args,
      totalCount,
      (transaction) => PaginationUtil.encodeCursor(transaction.id),
    );
    connection.pageInfo.hasNextPage = backward ? true : hasMore;
    connection.pageInfo.hasPreviousPage = backward ? hasMore : !!cursorId;
    return connection;
  }

  /**
   * Confirmed spending of the movements that pass these filters, by
   * category (the history's chart follows its filters). Only expenses
   * count: filtering by other types leaves nothing.
   */
  async spending(
    userId: string,
    filters: TransactionFilters | undefined,
    locale: AppLocale,
  ): Promise<TransactionSpending> {
    if (
      (filters?.type && filters.type !== TransactionType.expense) ||
      (filters?.types && !filters.types.includes(TransactionType.expense))
    ) {
      return { totalExpenses: 0, categoryBreakdown: [] };
    }
    const where: Prisma.TransactionWhereInput = { userId };
    if (filters) await this.applyFilters(userId, where, filters);
    where.type = TransactionType.expense;
    where.isPending = false;
    where.cancelledAt = null;
    // A bank movement that looks like a transfer between the user's own
    // accounts (waiting for their answer) isn't spending: leave it out
    // until they say it's an expense.
    where.AND = [
      ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
      categorizableWhere(),
      countedInTotalsWhere(),
    ];

    const groups = await this.prisma.transaction.groupBy({
      by: ['categoryId'],
      where,
      _sum: { amount: true },
    });
    const total = groups.reduce(
      (sum, g) => sum + Number(g._sum.amount ?? 0),
      0,
    );
    const ids = groups.flatMap((g) => (g.categoryId ? [g.categoryId] : []));
    const names = await loadCategoryI18n(this.prisma, ids, locale);
    return {
      totalExpenses: total,
      categoryBreakdown: groups.flatMap((g) => {
        if (!g.categoryId) return [];
        const amount = Number(g._sum.amount ?? 0);
        return [
          {
            categoryId: g.categoryId,
            categoryName: names.get(g.categoryId)?.name || 'Unknown',
            amount,
            percentage:
              total > 0 ? Math.round((amount / total) * 10000) / 100 : 0,
          },
        ];
      }),
    };
  }

  async findById(
    id: string,
    userId: string,
    unlocked = false,
  ): Promise<Transaction> {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
      include: {
        attachments: true,
        account: true,
        category: true,
        ...TRANSACTION_PRESENTATION_INCLUDE,
      },
    });

    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }

    // The detail reveals the original text of private movements ("ver
    // original"), except behind a protected rule until the PIN is entered.
    return mapTransaction(transaction, { reveal: true, unlocked });
  }

  /**
   * One-off display name and/or privacy for a single movement (feature 17),
   * without creating an alias rule. The original text is never modified.
   */
  async setAlias(
    id: string,
    userId: string,
    input: TransactionAliasInput,
  ): Promise<Transaction> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundError('Transaction not found');

    const data: Prisma.TransactionUpdateInput = {};
    if (input.displayName !== undefined) {
      const name = input.displayName?.trim() ?? '';
      if (name.length > MAX_ALIAS_NAME_LENGTH) {
        throw new ValidationError(
          `The display name must have at most ${MAX_ALIAS_NAME_LENGTH} characters`,
        );
      }
      data.aliasName = name || null;
    }
    if (input.isPrivate !== undefined && input.isPrivate !== null) {
      data.isPrivate = input.isPrivate;
    }
    const updated = await this.prisma.transaction.update({
      where: { id },
      data,
      include: TRANSACTION_PRESENTATION_INCLUDE,
    });
    return mapTransaction(updated);
  }

  async update(
    id: string,
    userId: string,
    input: UpdateTransactionInput,
    sync: SyncWrite = {},
  ): Promise<Transaction> {
    const existingTransaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
      include: {
        transferFrom: { select: { id: true } },
        transferTo: { select: { id: true } },
      },
    });

    if (!existingTransaction) {
      throw new NotFoundError('Transaction not found');
    }

    // Movements from the bank or a statement keep the bank's data; only the
    // category, the notes and "en proceso" are the user's (the name is
    // changed with an alias).
    if (existingTransaction.source !== TransactionSource.manual) {
      const changed = (
        Object.keys(input) as (keyof UpdateTransactionInput)[]
      ).filter(
        (key) =>
          !USER_EDITABLE_ON_IMPORTED.has(key) && input[key] !== undefined,
      );
      if (changed.length > 0) {
        throw new ValidationError(
          'Cannot modify imported transactions; only the category and notes can change',
        );
      }
    }

    // One side's amount alone would leave the transfer unbalanced.
    if (
      (existingTransaction.transferFrom || existingTransaction.transferTo) &&
      input.amount !== undefined &&
      input.amount !== Number(existingTransaction.amount)
    ) {
      throw new ValidationError(
        'Cannot change the amount of a transfer; delete it and create it again',
      );
    }

    // Moving it to another account (a mistake when it was recorded): only a
    // manual expense or income, not one a loan or a card plan owns.
    const target = await this.accountToMoveTo(
      existingTransaction,
      userId,
      input.accountId,
    );

    // Validate category belongs to user (if provided)
    if (input.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: {
          id: input.categoryId,
          ...visibleCategoryWhere(userId),
        },
      });

      if (!category) {
        throw new NotFoundError('Category not found');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await expectVersion(tx, 'Transaction', id, sync.expectedVersion, userId);
      // The balance only reflects confirmed transactions: undo the old effect
      // and apply the new one (amount and/or pending state may change).
      // Its direction stays (an adjustment or the incoming side of a
      // transfer keeps adding); only the amount may change.
      const effect = effectOf(existingTransaction);
      const newEffect =
        input.amount !== undefined ? withAmount(effect, input.amount) : effect;
      const before = appliedEffect(effect, notCounted(existingTransaction));
      const after = appliedEffect(
        newEffect,
        notCounted({
          isPending: input.isPending ?? existingTransaction.isPending,
          cancelledAt: existingTransaction.cancelledAt,
        }),
      );
      if (target) {
        // Out of the old account, into the new one.
        await moveBalance(tx, existingTransaction.accountId, -before);
        await moveBalance(tx, target.id, after);
        // Possible duplicates were of the old account's movements.
        await tx.duplicateSuggestion.deleteMany({
          where: {
            status: 'pending',
            OR: [{ keepTxnId: id }, { dropTxnId: id }],
          },
        });
      } else {
        await moveBalance(tx, existingTransaction.accountId, after - before);
      }

      return tx.transaction.update({
        where: { id },
        data: {
          ...input,
          ...(target && { currency: target.currency }),
          ...(input.notes !== undefined && {
            notes: input.notes.trim() || null,
          }),
          balanceEffect: newEffect,
          ...clientStamp(sync.clientWrittenAt),
          ...(input.txnDate && { txnDate: toLocalDateOnly(input.txnDate) }),
          // A category chosen by the user replaces any pending suggestion.
          ...(input.categoryId && {
            categorySource: CategorySource.manual,
            suggestedCategoryId: null,
            suggestedBy: null,
          }),
        },
      });
    });

    // A new merchant/description may match a different alias.
    if (input.merchantName !== undefined || input.description !== undefined) {
      await this.aliases.applyTo(userId, [id]);
    }
    return this.reload(updated);
  }

  /**
   * The account a movement moves to on edit, or null when it stays. Only a
   * manual expense or income moves (the API already refuses other fields on
   * imported ones); a card purchase in installments belongs to its card and
   * a loan's money is changed from the loan.
   */
  private async accountToMoveTo(
    current: {
      id: string;
      accountId: string;
      type: TransactionType;
      transferFrom: { id: string } | null;
      transferTo: { id: string } | null;
    },
    userId: string,
    accountId: string | undefined,
  ): Promise<{ id: string; currency: string } | null> {
    if (accountId === undefined || accountId === current.accountId) {
      return null;
    }
    if (
      current.transferFrom ||
      current.transferTo ||
      (current.type !== TransactionType.expense &&
        current.type !== TransactionType.income)
    ) {
      throw new ValidationError(
        'Only an expense or income can move to another account',
      );
    }
    const links = await this.prisma.transaction.findUnique({
      where: { id: current.id },
      select: {
        debtPurchase: { select: { id: true } },
        debtDisbursement: { select: { id: true } },
        debtCharge: { select: { id: true } },
      },
    });
    if (links?.debtPurchase) {
      throw new ValidationError(
        'A purchase in installments belongs to its card; it cannot move to another account',
      );
    }
    if (links?.debtDisbursement || links?.debtCharge) {
      throw new ValidationError(
        "A loan's money is changed from the loan, not from the movement",
      );
    }
    const target = await this.prisma.account.findFirst({
      where: { id: accountId, userId, archived: false },
      select: { id: true, currency: true },
    });
    if (!target) throw new NotFoundError('Account not found');
    return target;
  }

  /** The other side of a transfer movement, or null when it isn't one. */
  async findTransferCounterpart(
    id: string,
    userId: string,
  ): Promise<TransferCounterpart | null> {
    const side = {
      select: {
        id: true,
        accountId: true,
        source: true,
        originalType: true,
        _count: { select: { importedMatches: true } },
        account: { select: { name: true, metadata: true } },
      },
    } as const;
    const transfer = await this.prisma.transfer.findFirst({
      where: {
        OR: [{ fromTxnId: id }, { toTxnId: id }],
        fromTxn: { userId },
      },
      select: {
        id: true,
        convertedAt: true,
        fromTxnId: true,
        fromTxn: side,
        toTxn: side,
      },
    });
    if (!transfer) return null;
    const isSource = transfer.fromTxnId === id;
    const other = isSource ? transfer.toTxn : transfer.fromTxn;
    const nickname = (
      other.account.metadata as { nickname?: string | null } | null
    )?.nickname?.trim();
    return {
      transferId: transfer.id,
      converted: transfer.convertedAt !== null,
      transactionId: other.id,
      accountId: other.accountId,
      accountName: nickname || other.account.name,
      direction: isSource ? 'out' : 'in',
      keptOnDelete: keptWhenDissolved(other),
    };
  }

  /** The recurring payment this movement paid, if any. */
  async findRecurringPayment(
    id: string,
    userId: string,
  ): Promise<TransactionRecurringPayment | null> {
    const occurrence = await this.prisma.recurringOccurrence.findFirst({
      where: { transactionId: id, recurringExpense: { userId } },
      select: {
        id: true,
        dueDate: true,
        recurringExpense: { select: { id: true, name: true } },
      },
    });
    if (!occurrence) return null;
    return {
      occurrenceId: occurrence.id,
      recurringExpenseId: occurrence.recurringExpense.id,
      name: occurrence.recurringExpense.name,
      dueDate: occurrence.dueDate,
    };
  }

  /** The (first) loan payment this movement is, if any. Kept for older clients: see findLoanPayments. */
  async findLoanPayment(
    id: string,
    userId: string,
  ): Promise<TransactionLoanPayment | null> {
    const [first] = await this.findLoanPayments(id, userId);
    return first ?? null;
  }

  /**
   * Every loan this movement pays (one movement may pay several loans of
   * the same lender), each with what it put on each installment or
   * scheduled payment.
   */
  async findLoanPayments(
    id: string,
    userId: string,
  ): Promise<TransactionLoanPayment[]> {
    const payments = await this.prisma.debtPayment.findMany({
      where: { transactionId: id, debt: { userId } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
      select: {
        amount: true,
        debt: {
          select: {
            id: true,
            name: true,
            lenderName: true,
            lenderContact: { select: { name: true } },
          },
        },
        allocations: {
          select: {
            amount: true,
            installment: {
              select: {
                id: true,
                number: true,
                dueDate: true,
                charge: {
                  select: {
                    description: true,
                    installments: true,
                    _count: { select: { schedule: true } },
                  },
                },
              },
            },
            occurrence: { select: { id: true, dueDate: true } },
          },
        },
      },
    });
    if (payments.length === 0) return [];
    const occurrences = await this.prisma.recurringOccurrence.findMany({
      where: {
        transactionId: id,
        recurringExpense: {
          debtId: { in: payments.map((p) => p.debt.id) },
        },
      },
      select: {
        id: true,
        dueDate: true,
        recurringExpense: { select: { debtId: true } },
      },
    });
    const day = (d: Date | null | undefined) =>
      d ? d.getTime() : Number.POSITIVE_INFINITY;
    return payments.map((payment) => {
      const debt = payment.debt;
      const occurrence = occurrences.find(
        (o) => o.recurringExpense.debtId === debt.id,
      );
      let items: TransactionLoanPaymentItem[] = payment.allocations.flatMap(
        (a): TransactionLoanPaymentItem[] => {
          if (a.installment) {
            const row = a.installment;
            return [
              {
                id: row.id,
                kind: LenderItemKind.installment,
                description: row.charge.description ?? undefined,
                number: row.number,
                of: Math.max(
                  row.charge.installments ?? 1,
                  row.charge._count.schedule,
                ),
                dueDate: row.dueDate ?? undefined,
                amount: Number(a.amount),
              },
            ];
          }
          if (a.occurrence) {
            return [
              {
                id: a.occurrence.id,
                kind: LenderItemKind.occurrence,
                description: debt.name,
                number: 0,
                of: 0,
                dueDate: a.occurrence.dueDate,
                amount: Number(a.amount),
              },
            ];
          }
          return [];
        },
      );
      // A payment linked to its scheduled payment as a whole.
      if (items.length === 0 && occurrence) {
        items = [
          {
            id: occurrence.id,
            kind: LenderItemKind.occurrence,
            description: debt.name,
            number: 0,
            of: 0,
            dueDate: occurrence.dueDate,
            amount: Number(payment.amount),
          },
        ];
      }
      items.sort((a, b) => day(a.dueDate) - day(b.dueDate));
      return {
        debtId: debt.id,
        debtName: debt.name,
        lenderName: debt.lenderContact?.name ?? debt.lenderName ?? undefined,
        amount: Number(payment.amount),
        items,
        occurrenceId: occurrence?.id,
        dueDate: occurrence?.dueDate,
      };
    });
  }

  /**
   * The user's transactions in the account that look like the one about to
   * be created (same amount within a cent, within 3 days of its local day),
   * newest first. Lets the create flow warn about duplicates.
   */
  async findSimilar(
    userId: string,
    args: SimilarTransactionsArgs,
  ): Promise<Transaction[]> {
    const day = toLocalDateOnly(args.date);
    const transactions = await this.prisma.transaction.findMany({
      where: {
        userId,
        accountId: args.accountId,
        ...(args.type && { type: args.type }),
        amount: {
          gte: toCents(args.amount - SIMILAR_AMOUNT_TOLERANCE),
          lte: toCents(args.amount + SIMILAR_AMOUNT_TOLERANCE),
        },
        txnDate: {
          gte: addDays(day, -SIMILAR_DAYS_WINDOW),
          lte: addDays(day, SIMILAR_DAYS_WINDOW),
        },
      },
      orderBy: [{ txnDate: 'desc' }, { createdAt: 'desc' }],
      take: SIMILAR_MAX_RESULTS,
      include: TRANSACTION_PRESENTATION_INCLUDE,
    });
    return transactions.map((transaction) => mapTransaction(transaction));
  }

  /**
   * Deletes a movement, whatever its source (adjustments excepted):
   * - a bank or statement one is never imported again;
   * - one side of a transfer deletes the whole transfer: the other side is
   *   kept as an expense/income when it came from the bank or was
   *   converted, and deleted otherwise;
   * - a loan payment it paid stays as a payment without a movement, and
   *   goal contributions stay without one;
   * - the money of a loan is deleted from the loan.
   */
  async delete(
    id: string,
    userId: string,
    sync: SyncWrite = {},
  ): Promise<boolean> {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
      select: {
        ...DISSOLVE_SIDE_SELECT,
        debtCharge: { select: { id: true } },
        debtDisbursement: { select: { id: true } },
        bankDifferenceOf: { select: { id: true } },
      },
    });

    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }

    // Loan deposits add to the balance (unlike other adjustments): they are
    // undone from the loan, which reverts them correctly.
    if (transaction.debtCharge || transaction.debtDisbursement) {
      throw new ValidationError(
        'This movement is the money of a loan; delete it from the loan',
      );
    }

    // Older adjustments don't record which way they moved the balance, so
    // undoing one could get it wrong: the balance is set again instead.
    if (
      transaction.type === TransactionType.adjustment ||
      transaction.bankDifferenceOf
    ) {
      throw new ValidationError(
        'Balance adjustments cannot be deleted; update the balance instead',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await expectVersion(tx, 'Transaction', id, sync.expectedVersion, userId);
      const transfer = await transferOfMovement(tx, {
        OR: [{ fromTxnId: id }, { toTxnId: id }],
      });
      if (transfer) {
        await dissolveTransfer(tx, transfer);
        // This side may have been kept as an expense/income: it goes too.
        const still = await tx.transaction.findUnique({
          where: { id },
          select: DISSOLVE_SIDE_SELECT,
        });
        if (still) await removeMovement(tx, still);
        return;
      }
      await removeMovement(tx, transaction);
    });

    return true;
  }

  /**
   * "Marcar como cancelado": a credit card movement the bank cancelled stays
   * in the history but stops counting (balance, card cycles, totals). Not
   * for transfers, loan movements or adjustments.
   */
  async cancel(id: string, userId: string): Promise<Transaction> {
    await this.prisma.$transaction(async (tx) => {
      const movement = await tx.transaction.findFirst({
        where: { id, userId },
        select: { ...CANCELLABLE_SELECT, account: { select: { type: true } } },
      });
      if (!movement) throw new NotFoundError('Transaction not found');
      if (movement.account.type !== 'credit') {
        throw new ValidationError(
          'Only credit card movements can be marked cancelled',
        );
      }
      const block = cancelBlockOf(movement);
      if (block === 'cancelled') return;
      if (block) {
        throw new ValidationError(
          block === 'transfer'
            ? 'A transfer side cannot be cancelled; delete the transfer instead'
            : block === 'loan'
              ? 'This movement belongs to a loan or a purchase in installments; unlink it first'
              : 'Balance adjustments cannot be cancelled',
        );
      }
      await cancelMovement(tx, movement);
    });
    return this.findById(id, userId);
  }

  /**
   * "Es un ingreso" / "Es un gasto": records a plain expense as income or
   * the other way round (some banks send money in with the sign of money
   * out). With `remember`, an automatic name for that bank text says so:
   * the user's matching movements already recorded turn the same way and
   * the next synced ones arrive that way.
   */
  async changeDirection(
    userId: string,
    input: ChangeDirectionInput,
    unlocked = false,
  ): Promise<ChangeDirectionResult> {
    if (
      input.type !== TransactionType.income &&
      input.type !== TransactionType.expense
    ) {
      throw new ValidationError('A movement can only be income or expense');
    }
    await this.prisma.$transaction(async (tx) => {
      const movement = await tx.transaction.findFirst({
        where: { id: input.id, userId },
        select: { ...DIRECTION_SELECT, category: { select: { kind: true } } },
      });
      if (!movement) throw new NotFoundError('Transaction not found');
      const block = directionBlockOf(movement);
      if (block) throw new ValidationError(directionBlockMessage(block));
      await turnMovement(tx, movement, input.type, {
        categoryKind: movement.category?.kind,
      });
    });

    let alsoChanged = 0;
    if (input.remember) {
      const aliasId = await this.aliases.rememberDirection(
        userId,
        { ...input.remember, direction: input.type },
        unlocked,
      );
      alsoChanged = await this.turnAliasMovements(userId, aliasId, input.type);
    }
    return {
      transaction: await this.findById(input.id, userId, unlocked),
      alsoChanged,
    };
  }

  /**
   * The automatic name's plain expenses and income recorded the other way
   * turn to `direction`. Returns how many changed.
   */
  async turnAliasMovements(
    userId: string,
    aliasId: string,
    direction: TransactionType,
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const movements = await tx.transaction.findMany({
        where: {
          userId,
          aliasId,
          type: oppositeOf(direction),
        },
        select: { ...DIRECTION_SELECT, category: { select: { kind: true } } },
      });
      let changed = 0;
      for (const movement of movements) {
        if (directionBlockOf(movement)) continue;
        await turnMovement(tx, movement, direction, {
          categoryKind: movement.category?.kind,
        });
        changed += 1;
      }
      return changed;
    });
  }

  /** "Reactivar": a cancelled movement counts again. */
  async restore(id: string, userId: string): Promise<Transaction> {
    await this.prisma.$transaction(async (tx) => {
      const movement = await tx.transaction.findFirst({
        where: { id, userId },
        select: CANCELLABLE_SELECT,
      });
      if (!movement) throw new NotFoundError('Transaction not found');
      await restoreMovement(tx, movement);
    });
    return this.findById(id, userId);
  }

  /**
   * Before cancelling: whether the confirmed statement whose period covers
   * the movement lists it, and whether it shows its reversal.
   */
  async cancellationCheck(
    id: string,
    userId: string,
  ): Promise<CancellationCheckResult> {
    const movement = await this.prisma.transaction.findFirst({
      where: { id, userId },
      select: { id: true, accountId: true, amount: true, txnDate: true },
    });
    if (!movement) throw new NotFoundError('Transaction not found');
    const statement = await this.prisma.statementImport.findFirst({
      where: {
        userId,
        accountId: movement.accountId,
        status: 'confirmed',
        periodStart: { lte: movement.txnDate },
        periodEnd: { gte: movement.txnDate },
      },
      orderBy: { periodEnd: 'asc' },
      select: {
        statementDate: true,
        periodEnd: true,
        lines: {
          select: { matchedTransactionId: true, kind: true, amount: true },
        },
      },
    });
    return checkCancellation(
      { id: movement.id, amount: Number(movement.amount) },
      statement
        ? {
            closedOn: (statement.statementDate ?? statement.periodEnd)!
              .toISOString()
              .slice(0, 10),
            lines: statement.lines.map((line) => ({
              matchedTransactionId: line.matchedTransactionId,
              credit: !DEBIT_KINDS.has(line.kind),
              amount: Number(line.amount),
            })),
          }
        : null,
    );
  }

  /**
   * Stores a receipt/invoice in the private bucket and attaches it to the
   * user's transaction. The type comes from the file's bytes, not the name.
   */
  async uploadAttachment(
    userId: string,
    transactionId: string,
    file: { buffer: Buffer; size: number; originalname?: string },
    /** Chosen by the device (offline queue): a retried upload returns the same attachment. */
    sync: { id?: string } = {},
  ): Promise<Attachment> {
    if (
      (await claimClientId(
        this.prisma,
        'Attachment',
        sync.id,
        userId,
        `SELECT t."userId" AS owner FROM "Attachment" a JOIN "Transaction" t ON t."id" = a."transactionId" WHERE a."id" = $1`,
      )) === 'exists'
    ) {
      return mapAttachment(
        await this.prisma.attachment.findUniqueOrThrow({
          where: { id: sync.id },
        }),
      );
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new ValidationError('The file exceeds 10 MB');
    }
    const type = detectFileType(file.buffer);
    if (!type) {
      throw new ValidationError(
        'Only PDF, JPEG, PNG, WEBP or HEIC files are allowed',
      );
    }
    const transaction = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      select: { id: true, _count: { select: { attachments: true } } },
    });
    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }
    if (transaction._count.attachments >= MAX_ATTACHMENTS_PER_TRANSACTION) {
      throw new ValidationError(
        `A transaction can have at most ${MAX_ATTACHMENTS_PER_TRANSACTION} attachments`,
      );
    }

    const id = sync.id ?? randomUUID();
    const fileKey = S3StorageService.key(
      userId,
      'attachments',
      id,
      type.extension,
    );
    await this.storage.put(fileKey, file.buffer, type.mime);
    try {
      const attachment = await this.prisma.attachment.create({
        data: {
          id,
          transactionId,
          fileKey,
          fileName: safeFileName(
            file.originalname,
            `adjunto.${type.extension}`,
          ),
          fileType: type.mime,
          fileSize: file.size,
        },
      });
      return mapAttachment(attachment);
    } catch (error) {
      await this.storage.delete(fileKey);
      throw error;
    }
  }

  /** The attachment's file, only for the owner of the transaction. */
  async openAttachment(
    id: string,
    userId: string,
  ): Promise<{ file: StoredObject; fileName: string; fileType: string }> {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, transaction: { userId } },
    });
    if (!attachment?.fileKey) {
      throw new NotFoundError('Attachment not found');
    }
    return {
      file: await this.storage.open(attachment.fileKey),
      fileName: attachment.fileName ?? `adjunto-${id}`,
      fileType: attachment.fileType,
    };
  }

  async removeAttachment(id: string, userId: string): Promise<boolean> {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, transaction: { userId } },
    });

    if (!attachment) {
      throw new NotFoundError('Attachment not found');
    }

    await this.prisma.attachment.delete({ where: { id } });
    if (attachment.fileKey) await this.storage.delete(attachment.fileKey);
    return true;
  }

  async bulkCreate(
    userId: string,
    transactions: CreateTransactionInput[],
  ): Promise<Transaction[]> {
    if (transactions.length === 0) {
      return [];
    }

    // Validate all accounts belong to user
    const accountIds = [...new Set(transactions.map((t) => t.accountId))];
    const accounts = await this.prisma.account.findMany({
      where: { id: { in: accountIds }, userId },
    });

    if (accounts.length !== accountIds.length) {
      throw new NotFoundError('One or more accounts not found');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const results: Prisma.TransactionGetPayload<Record<string, never>>[] = [];

      for (const input of transactions) {
        const { categoryId, categorySource } = input.categoryId
          ? {
              categoryId: input.categoryId,
              categorySource: CategorySource.manual,
            }
          : await this.autoCategory(userId, input);

        const transaction = await tx.transaction.create({
          data: {
            userId,
            accountId: input.accountId,
            categoryId,
            categorySource,
            type: input.type,
            amount: input.amount,
            balanceEffect: defaultEffect(input.type, input.amount),
            currency: input.currency,
            txnDate: toLocalDateOnly(input.txnDate),
            description: input.description,
            merchantName: input.merchantName,
            isPending: input.isPending || false,
            source: TransactionSource.imported,
          },
        });

        await moveBalance(
          tx,
          input.accountId,
          appliedEffect(
            defaultEffect(input.type, input.amount),
            transaction.isPending,
          ),
        );

        results.push(transaction);
      }

      return results;
    });

    await this.aliases.applyTo(
      userId,
      created.map((transaction) => transaction.id),
    );
    const rows = await this.prisma.transaction.findMany({
      where: { id: { in: created.map((transaction) => transaction.id) } },
      include: TRANSACTION_PRESENTATION_INCLUDE,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return created.map((transaction) =>
      mapTransaction(byId.get(transaction.id) ?? transaction),
    );
  }

  async recategorizeTransaction(
    id: string,
    userId: string,
    categoryId: string,
  ): Promise<Transaction> {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }

    // Validate category belongs to user
    const category = await this.prisma.category.findFirst({
      where: {
        id: categoryId,
        ...visibleCategoryWhere(userId),
      },
    });

    if (!category) {
      throw new NotFoundError('Category not found');
    }

    const updatedTransaction = await this.prisma.transaction.update({
      where: { id },
      data: {
        categoryId,
        categorySource: CategorySource.manual,
        suggestedCategoryId: null,
        suggestedBy: null,
      },
      include: TRANSACTION_PRESENTATION_INCLUDE,
    });

    return mapTransaction(updatedTransaction);
  }

  async markAsPending(
    id: string,
    userId: string,
    isPending: boolean,
  ): Promise<Transaction> {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      throw new NotFoundError('Transaction not found');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Adjust account balance based on pending status change
      // Confirming applies its effect; marking it pending takes it back.
      if (transaction.isPending !== isPending && !transaction.cancelledAt) {
        const effect = effectOf(transaction);
        await moveBalance(
          tx,
          transaction.accountId,
          isPending ? -effect : effect,
        );
      }

      const updatedTransaction = await tx.transaction.update({
        where: { id },
        data: { isPending },
        include: TRANSACTION_PRESENTATION_INCLUDE,
      });

      return mapTransaction(updatedTransaction);
    });
  }

  async getTransactionSummary(
    userId: string,
    dateFrom: Date,
    dateTo: Date,
  ): Promise<{
    totalIncome: number;
    totalExpenses: number;
    netCashFlow: number;
    transactionCount: number;
  }> {
    const summary = await this.prisma.transaction.aggregate({
      where: {
        userId,
        txnDate: {
          gte: dateFrom,
          lte: dateTo,
        },
        isPending: false,
        cancelledAt: null,
        type: { not: 'transfer' }, // Exclude transfers to avoid double counting
        AND: [countedInTotalsWhere()],
      },
      _sum: {
        amount: true,
      },
      _count: {
        id: true,
      },
    });

    // Separate income and expenses
    const incomeTransactions = await this.prisma.transaction.aggregate({
      where: {
        userId,
        type: 'income',
        txnDate: {
          gte: dateFrom,
          lte: dateTo,
        },
        isPending: false,
        cancelledAt: null,
        AND: [countedInTotalsWhere()],
      },
      _sum: {
        amount: true,
      },
    });

    const expenseTransactions = await this.prisma.transaction.aggregate({
      where: {
        userId,
        type: 'expense',
        txnDate: {
          gte: dateFrom,
          lte: dateTo,
        },
        isPending: false,
        cancelledAt: null,
        AND: [countedInTotalsWhere()],
      },
      _sum: {
        amount: true,
      },
    });

    const totalIncome = Number(incomeTransactions._sum.amount || 0);
    const totalExpenses = Number(expenseTransactions._sum.amount || 0);

    return {
      totalIncome,
      totalExpenses,
      netCashFlow: totalIncome - totalExpenses,
      transactionCount: summary._count.id,
    };
  }

  /**
   * Category for a new movement the user did not categorize: a merchant
   * rule first, then the most frequent category of similar merchants.
   */
  private async autoCategory(
    userId: string,
    input: { merchantName?: string | null; description?: string | null },
  ): Promise<{ categoryId?: string; categorySource?: CategorySource }> {
    const ruleCategory = await this.rules.categoryFor(userId, ruleText(input));
    if (ruleCategory) {
      return { categoryId: ruleCategory, categorySource: CategorySource.rule };
    }
    if (input.merchantName) {
      const guess = await this.suggestCategoryForMerchant(
        userId,
        input.merchantName,
      );
      if (guess) {
        return { categoryId: guess.id, categorySource: CategorySource.rule };
      }
    }
    return {};
  }

  /** Reads a movement again with its alias and suggestion (after aliases ran). */
  private async reload(
    row: Prisma.TransactionGetPayload<Record<string, never>>,
  ): Promise<Transaction> {
    const fresh = await this.prisma.transaction.findUnique({
      where: { id: row.id },
      include: TRANSACTION_PRESENTATION_INCLUDE,
    });
    return mapTransaction(fresh ?? row);
  }

  private async suggestCategoryForMerchant(
    userId: string,
    merchantName: string,
  ): Promise<{ id: string } | null> {
    if (!merchantName) {
      return null;
    }

    // Find transactions with similar merchant names and their categories
    const similarTransactions = await this.prisma.transaction.findMany({
      where: {
        userId,
        merchantName: {
          contains: merchantName.split(' ')[0], // Match first word of merchant name
          mode: 'insensitive',
        },
        categoryId: { not: null },
      },
      include: {
        category: true,
      },
      orderBy: {
        txnDate: 'desc',
      },
      take: 5,
    });

    if (similarTransactions.length === 0) {
      return null;
    }

    // Count category occurrences
    const categoryCount: Record<string, number> = {};

    for (const txn of similarTransactions) {
      if (txn.categoryId) {
        categoryCount[txn.categoryId] =
          (categoryCount[txn.categoryId] || 0) + 1;
      }
    }

    // Find the most common category
    const mostCommonCategoryId = Object.keys(categoryCount).reduce(
      (maxId, currentId) =>
        categoryCount[currentId] > (categoryCount[maxId] || 0)
          ? currentId
          : maxId,
      Object.keys(categoryCount)[0],
    );

    return mostCommonCategoryId ? { id: mostCommonCategoryId } : null;
  }

  private async applyFilters(
    userId: string,
    where: Prisma.TransactionWhereInput,
    filters: TransactionFilters,
  ): Promise<void> {
    // Conditions that must all hold; AND, so they never clash with the
    // search's OR.
    const and: Prisma.TransactionWhereInput[] = [];

    if (filters.accountId) {
      where.accountId = filters.accountId;
    }

    // A list, even empty (every box unchecked, so nothing passes).
    if (filters.accountIds) {
      and.push({ accountId: { in: filters.accountIds } });
    }

    if (filters.types) {
      and.push({ type: { in: filters.types } });
    }

    if (filters.categoryIds || filters.includeUncategorized) {
      const ids = (
        await Promise.all(
          (filters.categoryIds ?? []).map((id) =>
            this.categoryWithDescendants(userId, id),
          ),
        )
      ).flat();
      const anyOf: Prisma.TransactionWhereInput[] = [];
      if (ids.length) anyOf.push({ categoryId: { in: [...new Set(ids)] } });
      if (filters.includeUncategorized) anyOf.push({ categoryId: null });
      const inCategories: Prisma.TransactionWhereInput =
        anyOf.length === 0
          ? { id: { in: [] } }
          : anyOf.length === 1
            ? anyOf[0]
            : { OR: anyOf };
      and.push(
        filters.categoriesForExpensesOnly
          ? {
              OR: [{ type: { not: TransactionType.expense } }, inCategories],
            }
          : inCategories,
      );
    }

    if (filters.categoryId) {
      // A parent category includes its subcategories.
      const ids = await this.categoryWithDescendants(
        userId,
        filters.categoryId,
      );
      where.categoryId = ids.length === 1 ? ids[0] : { in: ids };
    }

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.source) {
      where.source = filters.source;
    }

    if (filters.isPending !== undefined) {
      where.isPending = filters.isPending;
    }

    if (filters.statuses) {
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        { OR: statusWhere(filters.statuses) },
      ];
    }

    if (filters.aliasId) {
      // The movements that show this rule's name (a one-off name wins).
      where.aliasId = filters.aliasId;
      where.aliasName = null;
    }

    if (filters.startDate || filters.endDate) {
      where.txnDate = {};
      if (filters.startDate) {
        where.txnDate.gte = filters.startDate;
      }
      if (filters.endDate) {
        where.txnDate.lte = filters.endDate;
      }
    }

    if (filters.uncategorized !== undefined && filters.uncategorized !== null) {
      // Overrides categoryId: "uncategorized" means no category at all.
      where.categoryId = filters.uncategorized ? null : { not: null };
    }

    if (filters.categorizable) {
      and.push(categorizableWhere());
    }

    if (filters.hasSuggestion !== undefined && filters.hasSuggestion !== null) {
      where.suggestedCategoryId = filters.hasSuggestion ? { not: null } : null;
    }

    if (filters.search?.trim()) {
      where.OR = this.searchConditions(filters.search.trim());
    }

    if (and.length) where.AND = and;
  }

  /**
   * Search matches what the user sees (the display name: one-off alias, else
   * the alias rule) and the original text only when the movement is not
   * private, so a private movement is never found by its original text.
   */
  private searchConditions(search: string): Prisma.TransactionWhereInput[] {
    const contains = { contains: search, mode: 'insensitive' as const };
    return [
      { aliasName: contains },
      { aliasName: null, alias: { is: { displayName: contains } } },
      {
        isPrivate: false,
        OR: [{ aliasId: null }, { alias: { is: { isPrivate: false } } }],
        AND: [{ OR: [{ description: contains }, { merchantName: contains }] }],
      },
    ];
  }

  /** The category and every subcategory below it visible to the user. */
  private async categoryWithDescendants(
    userId: string,
    categoryId: string,
  ): Promise<string[]> {
    const ids = [categoryId];
    let level = [categoryId];
    for (let depth = 0; depth < MAX_CATEGORY_DEPTH && level.length; depth++) {
      const children = await this.prisma.category.findMany({
        where: {
          parentId: { in: level },
          OR: [{ userId }, { userId: null }],
        },
        select: { id: true },
      });
      level = children.map((c) => c.id).filter((id) => !ids.includes(id));
      ids.push(...level);
    }
    return ids;
  }
}

/**
 * The movements in any of these states ("Estado" in the history): pending,
 * completed (confirmed, "en proceso" included) and cancelled. An empty list
 * matches nothing.
 */
export function statusWhere(
  statuses: readonly TransactionStatus[],
): Prisma.TransactionWhereInput[] {
  const by: Record<TransactionStatus, Prisma.TransactionWhereInput> = {
    [TransactionStatus.pending]: { isPending: true, cancelledAt: null },
    [TransactionStatus.completed]: { isPending: false, cancelledAt: null },
    [TransactionStatus.cancelled]: { cancelledAt: { not: null } },
  };
  return statuses.length > 0
    ? [...new Set(statuses)].map((status) => by[status])
    : [{ id: { in: [] } }];
}

function directionBlockMessage(block: NonNullable<DirectionBlock>): string {
  switch (block) {
    case 'transfer':
      return 'A transfer side cannot change; turn the transfer back into a movement first';
    case 'loan':
      return 'This movement belongs to a loan or a purchase in installments; unlink it first';
    case 'recurring':
      return 'This movement paid a scheduled payment; unlink it first';
    case 'cancelled':
      return 'Reactivate the movement first';
    default:
      return 'Only an expense or an income can change';
  }
}
