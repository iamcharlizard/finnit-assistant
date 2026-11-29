/**
 * Offline sync against a real, throwaway database (migrated with
 * `prisma migrate deploy`): the pull window, deletions, idempotent pushes
 * and conflicts. Skipped unless SYNC_TEST_DATABASE_URL is set:
 *   SYNC_TEST_DATABASE_URL=postgresql://…/finnit_sync_check pnpm jest sync.integration
 */
import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { AccountType, TransactionType } from '@finnit/database';

import { PrismaService } from '../../services/prisma.service';
import { AccountsService } from '../accounts/accounts.service';
import { MerchantAliasesService } from '../categorization/merchant-aliases.service';
import { MerchantRulesService } from '../categorization/merchant-rules.service';
import { CategoriesService } from '../categories/categories.service';
import { DuplicatesService } from '../duplicates/duplicates.service';
import { S3StorageService } from '../storage/s3-storage.service';
import { TransactionsService } from '../transactions/transactions.service';
import { TransferSuggestionsService } from '../transfers/transfer-suggestions.service';
import { TransfersService } from '../transfers/transfers.service';
import { TranslationService } from '../translation/translation.service';
import { BudgetsService } from '../budgets/budgets.service';
import { ContactsService } from '../contacts/contacts.service';
import { GoalsResolver } from '../goals/goals.resolver';
import { GoalsService } from '../goals/goals.service';
import { CardInstallmentsService } from '../debts/card-installments.service';
import { DebtsService } from '../debts/debts.service';
import { LoansService } from '../debts/loans.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { RecurringSuggestionsService } from '../recurring-expenses/suggestions/recurring-suggestions.service';
import {
  SyncChangesService,
  type SyncChangesPage,
} from './sync-changes.service';
import { SyncPushService, type SyncOp } from './sync-push.service';

const DATABASE_URL = process.env.SYNC_TEST_DATABASE_URL;

(DATABASE_URL ? describe : describe.skip)('offline sync (integration)', () => {
  let prisma: PrismaService;
  let moduleRef: TestingModule;
  let changes: SyncChangesService;
  let pushes: SyncPushService;
  let userId: string;
  let otherUserId: string;
  let accountId: string;

  /** Every page of a pull, from `cursor` until the window is drained. */
  const pullAll = async (cursor: string | null) => {
    const pages: SyncChangesPage[] = [];
    let next = cursor;
    for (;;) {
      const page = await changes.changes(userId, next, 7);
      pages.push(page);
      next = page.cursor;
      if (!page.hasMore) break;
    }
    return {
      rows: pages.flatMap((p) => p.rows),
      tombstones: pages.flatMap((p) => p.tombstones),
      cursor: next,
    };
  };

  const op = (
    partial: Partial<SyncOp> & Pick<SyncOp, 'entity' | 'kind'>,
  ): SyncOp => ({
    opId: randomUUID(),
    clientWrittenAt: new Date(),
    ...partial,
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = DATABASE_URL;
    moduleRef = await Test.createTestingModule({
      providers: [
        PrismaService,
        SyncChangesService,
        SyncPushService,
        TransactionsService,
        TransfersService,
        AccountsService,
        CategoriesService,
        DuplicatesService,
        RecurringExpensesService,
        DebtsService,
        LoansService,
        CardInstallmentsService,
        BudgetsService,
        GoalsService,
        GoalsResolver,
        { provide: RecurringSuggestionsService, useValue: {} },
        { provide: TransferSuggestionsService, useValue: {} },
        ContactsService,
        { provide: TranslationService, useValue: {} },
        { provide: S3StorageService, useValue: {} },
        MerchantAliasesService,
        {
          provide: MerchantRulesService,
          useValue: {
            match: jest.fn().mockResolvedValue(new Map()),
            categoryFor: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();
    const module = moduleRef;
    prisma = module.get(PrismaService);
    await prisma.$connect();
    changes = module.get(SyncChangesService);
    pushes = module.get(SyncPushService);

    const stamp = Date.now();
    userId = (
      await prisma.user.create({
        data: { name: 'Sync check', email: `sync-${stamp}@test.local` },
      })
    ).id;
    otherUserId = (
      await prisma.user.create({
        data: { name: 'Someone else', email: `sync-other-${stamp}@test.local` },
      })
    ).id;
    accountId = (
      await prisma.account.create({
        data: {
          userId,
          type: AccountType.debit,
          name: 'Débito',
          currency: 'MXN',
          balanceCurrent: 1000,
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("pulls everything first, then only what changed (with deletions), never another user's rows", async () => {
    const first = await pullAll(null);
    expect(
      first.rows.some((r) => r.entity === 'Account' && r.id === accountId),
    ).toBe(true);
    expect(
      first.rows.some((r) => r.entity === 'User' && r.id === otherUserId),
    ).toBe(false);
    const user = first.rows.find((r) => r.entity === 'User');
    expect(user?.data).not.toHaveProperty('passwordHash');

    const created = await prisma.transaction.create({
      data: {
        userId,
        accountId,
        type: TransactionType.expense,
        amount: 50,
        balanceEffect: -50,
        currency: 'MXN',
        txnDate: new Date(),
        description: 'OXXO',
        source: 'manual',
      },
    });
    const second = await pullAll(first.cursor);
    expect(second.rows.map((r) => r.id)).toContain(created.id);
    expect(second.rows.some((r) => r.id === accountId)).toBe(false);

    await prisma.transaction.delete({ where: { id: created.id } });
    const third = await pullAll(second.cursor);
    expect(third.tombstones).toEqual([
      expect.objectContaining({ entity: 'Transaction', id: created.id }),
    ]);
  });

  it("never sends a private movement's bank text", async () => {
    const hidden = await prisma.transaction.create({
      data: {
        userId,
        accountId,
        type: TransactionType.expense,
        amount: 10,
        balanceEffect: -10,
        currency: 'MXN',
        txnDate: new Date(),
        description: 'SECRET SHOP',
        notes: 'secret note',
        isPrivate: true,
        source: 'manual',
      },
    });
    const row = await changes.row(userId, 'Transaction', hidden.id);
    expect(row?.data).toMatchObject({
      description: null,
      notes: null,
      privateHidden: true,
    });
  });

  it("creates once with the device's id, however many times the push is sent", async () => {
    const id = randomUUID();
    const create = op({
      entity: 'Transaction',
      kind: 'create',
      entityId: id,
      args: {
        input: {
          accountId,
          type: 'expense',
          amount: 25,
          currency: 'MXN',
          txnDate: '2026-11-20',
          description: 'Café',
        },
      },
    });
    const [first] = await pushes.push(userId, 'device-1', [create]);
    const [again] = await pushes.push(userId, 'device-1', [create]);
    const [newOpSameId] = await pushes.push(userId, 'device-1', [
      { ...create, opId: randomUUID() },
    ]);
    expect([first?.status, again?.status, newOpSameId?.status]).toEqual([
      'APPLIED',
      'APPLIED',
      'APPLIED',
    ]);
    expect(await prisma.transaction.count({ where: { id } })).toBe(1);
    const account = await prisma.account.findUniqueOrThrow({
      where: { id: accountId },
    });
    expect(Number(account.balanceCurrent)).toBe(975);

    const [taken] = await pushes.push(otherUserId, 'device-2', [
      { ...create, opId: randomUUID() },
    ]);
    expect(taken).toMatchObject({ status: 'REJECTED' });
  });

  it("asks when the user's fields changed on the server, applies when only derived ones did", async () => {
    const id = randomUUID();
    await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'create',
        entityId: id,
        args: {
          input: {
            accountId,
            type: 'expense',
            amount: 30,
            currency: 'MXN',
            txnDate: '2026-11-21',
            description: 'Uber',
          },
        },
      }),
    ]);
    const base = (await changes.row(userId, 'Transaction', id))!;

    // Another device renames it: the user's field changed.
    await prisma.transaction.update({
      where: { id },
      data: { notes: 'from the web' },
    });
    const [conflict] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'update',
        entityId: id,
        baseVersion: base.version,
        baseValues: base.data,
        args: { input: { notes: 'from the phone' } },
      }),
    ]);
    expect(conflict).toMatchObject({ status: 'CONFLICT', deleted: false });
    expect(conflict?.serverRow?.data).toMatchObject({ notes: 'from the web' });

    // Only a derived field moved (a suggestion): the phone's edit applies.
    const now = (await changes.row(userId, 'Transaction', id))!;
    await prisma.transaction.update({
      where: { id },
      data: { suggestedBy: 'rule' },
    });
    const [applied] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'update',
        entityId: id,
        baseVersion: now.version,
        baseValues: now.data,
        args: { input: { notes: 'from the phone' } },
      }),
    ]);
    expect(applied).toMatchObject({ status: 'APPLIED' });
    expect(
      (await prisma.transaction.findUniqueOrThrow({ where: { id } })).notes,
    ).toBe('from the phone');
  });

  it('reports an edit of something deleted elsewhere as a conflict, and a repeated delete as done', async () => {
    const id = randomUUID();
    await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'create',
        entityId: id,
        args: {
          input: {
            accountId,
            type: 'expense',
            amount: 5,
            currency: 'MXN',
            txnDate: '2026-11-22',
            description: 'Chicle',
          },
        },
      }),
    ]);
    const base = (await changes.row(userId, 'Transaction', id))!;
    const [deleted] = await pushes.push(userId, 'device-2', [
      op({
        entity: 'Transaction',
        kind: 'delete',
        entityId: id,
        baseVersion: base.version,
      }),
    ]);
    expect(deleted).toMatchObject({ status: 'APPLIED' });

    const [edit] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'update',
        entityId: id,
        baseVersion: base.version,
        baseValues: base.data,
        args: { input: { notes: 'too late' } },
      }),
    ]);
    expect(edit).toMatchObject({
      status: 'CONFLICT',
      deleted: true,
      serverRow: null,
    });

    const [again] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transaction',
        kind: 'delete',
        entityId: id,
        baseVersion: base.version,
      }),
    ]);
    expect(again).toMatchObject({ status: 'APPLIED' });
  });

  it('rejects a transfer without enough money, with its reason', async () => {
    const savings = await prisma.account.create({
      data: {
        userId,
        type: AccountType.savings,
        name: 'Ahorro',
        currency: 'MXN',
        balanceCurrent: 0,
      },
    });
    const [result] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Transfer',
        kind: 'create',
        entityId: randomUUID(),
        args: {
          input: {
            fromAccountId: savings.id,
            toAccountId: accountId,
            amount: 100,
            txnDate: '2026-11-23',
          },
          fromTxnId: randomUUID(),
          toTxnId: randomUUID(),
        },
      }),
    ]);
    expect(result).toMatchObject({
      status: 'REJECTED',
      code: 'INSUFFICIENT_BALANCE',
    });
  });

  it('pays a scheduled payment the server had not generated, found by its date', async () => {
    const now = new Date();
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 10),
    );
    const far = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 6, 10),
    );
    const expenseId = randomUUID();
    const [created] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'RecurringExpense',
        kind: 'create',
        entityId: expenseId,
        args: {
          input: {
            name: `Gimnasio ${Date.now()}`,
            kind: 'membership',
            trackingMode: 'manual',
            frequency: 'monthly',
            startDate: start.toISOString(),
            amount: 600,
            accountId,
          },
        },
      }),
    ]);
    expect(created).toMatchObject({ status: 'APPLIED' });
    const virtualId = `v~${expenseId}~${far.toISOString().slice(0, 10)}`;
    const pay = op({
      entity: 'RecurringOccurrence',
      kind: 'pay',
      entityId: virtualId,
      args: {
        occurrenceId: virtualId,
        recurringExpenseId: expenseId,
        scheduleDate: far.toISOString(),
      },
    });
    expect((await pushes.push(userId, 'device-1', [pay]))[0]).toMatchObject({
      status: 'APPLIED',
    });
    // Sent again after a dropped answer: same answer, still one payment.
    expect((await pushes.push(userId, 'device-1', [pay]))[0]).toMatchObject({
      status: 'APPLIED',
    });
    const paid = await prisma.recurringOccurrence.findMany({
      where: { recurringExpenseId: expenseId, status: 'paid' },
    });
    expect(paid.map((o) => o.dueDate.toISOString())).toEqual([
      far.toISOString(),
    ]);
  });

  it("records a debt payment with the device's ids for the movement and the payment", async () => {
    const debtId = randomUUID();
    const transactionId = randomUUID();
    const paymentId = randomUUID();
    const before = await prisma.account.findUniqueOrThrow({
      where: { id: accountId },
    });
    const results = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Debt',
        kind: 'create',
        entityId: debtId,
        args: {
          input: { name: 'Préstamo de Ana', kind: 'other', principal: 800 },
        },
      }),
      op({
        entity: 'Debt',
        kind: 'recordPayment',
        entityId: debtId,
        args: {
          input: { debtId, accountId, amount: 200, date: '2026-11-20' },
          transactionId,
          paymentId,
        },
      }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['APPLIED', 'APPLIED']);
    const payment = await prisma.debtPayment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    expect(payment).toMatchObject({ debtId, transactionId });
    const after = await prisma.account.findUniqueOrThrow({
      where: { id: accountId },
    });
    expect(Number(after.balanceCurrent)).toBe(
      Number(before.balanceCurrent) - 200,
    );
  });

  it("creates budgets and goals with the device's ids; contributions add to the goal", async () => {
    const category = await prisma.category.create({
      data: { userId, name: `Súper ${Date.now()}`, kind: 'expense' },
    });
    const budgetId = randomUUID();
    const goalId = randomUUID();
    const contributionId = randomUUID();
    const results = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Budget',
        kind: 'create',
        entityId: budgetId,
        args: {
          input: {
            year: 2031,
            month: 1,
            currency: 'MXN',
            amountTotal: 5000,
            categories: [{ categoryId: category.id, capAmount: 1500 }],
          },
        },
      }),
      op({
        entity: 'Budget',
        kind: 'update',
        entityId: budgetId,
        args: {
          input: { categories: [{ categoryId: category.id, capAmount: 1800 }] },
        },
      }),
      op({
        entity: 'Goal',
        kind: 'create',
        entityId: goalId,
        args: {
          input: {
            name: `Viaje ${Date.now()}`,
            targetAmount: 12000,
            currency: 'MXN',
            dueDate: '2027-11-29',
          },
        },
      }),
      op({
        entity: 'Goal',
        kind: 'addContribution',
        entityId: goalId,
        args: {
          input: { goalId, amount: 3000, date: '2026-11-29' },
          contributionId,
        },
      }),
    ]);
    expect(results.map((r) => [r.status, r.message ?? null])).toEqual([
      ['APPLIED', null],
      ['APPLIED', null],
      ['APPLIED', null],
      ['APPLIED', null],
    ]);
    const caps = await prisma.bUDGET_CATEGORY.findMany({ where: { budgetId } });
    expect(caps.map((c) => Number(c.capAmount))).toEqual([1800]);
    const goal = await prisma.goal.findUniqueOrThrow({ where: { id: goalId } });
    expect(Number(goal.currentAmount)).toBe(3000);
    expect(
      await prisma.goalContribution.findUnique({
        where: { id: contributionId },
      }),
    ).not.toBeNull();
  });

  it('names movements with an automatic name made offline; a contact made twice keeps the first id', async () => {
    const merchant = `CAFETERIA ${Date.now()}`;
    const txn = await prisma.transaction.create({
      data: {
        userId,
        accountId,
        type: TransactionType.expense,
        amount: 45,
        balanceEffect: -45,
        currency: 'MXN',
        txnDate: new Date('2026-11-20'),
        merchantName: merchant,
        source: 'imported',
      },
    });
    const aliasId = randomUUID();
    const [alias] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'MerchantAlias',
        kind: 'create',
        entityId: aliasId,
        args: {
          input: {
            matchType: 'contains',
            pattern: merchant.toLowerCase(),
            displayName: 'Mi café',
          },
        },
      }),
    ]);
    expect(alias).toMatchObject({ status: 'APPLIED' });
    expect(
      (await prisma.transaction.findUniqueOrThrow({ where: { id: txn.id } }))
        .aliasId,
    ).toBe(aliasId);

    const name = `Ana ${Date.now()}`;
    const existing = await prisma.contact.create({ data: { userId, name } });
    const deviceContact = randomUUID();
    const [contact] = await pushes.push(userId, 'device-2', [
      op({
        entity: 'Contact',
        kind: 'create',
        entityId: deviceContact,
        args: { input: { name: name.toUpperCase() } },
      }),
    ]);
    expect(contact).toMatchObject({ status: 'APPLIED', realId: existing.id });
  });

  it('refuses a web edit made on an older version, and syncRow shows the current one', async () => {
    const resolver = moduleRef.get(GoalsResolver);
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Coche ${Date.now()}`,
        targetAmount: 50000,
        currency: 'MXN',
      },
    });
    const user = { id: userId } as never;
    // Another device renames it: version 2.
    await resolver.updateGoal(
      user,
      goal.id,
      { name: `Auto ${Date.now()}` },
      goal.version,
    );
    await expect(
      resolver.updateGoal(user, goal.id, { targetAmount: 60000 }, goal.version),
    ).rejects.toMatchObject({ extensions: { code: 'STALE_VERSION' } });
    const row = await changes.row(userId, 'Goal', goal.id);
    expect(row?.version).toBe(goal.version + 1);
    // Saved on the current version, it goes through.
    await expect(
      resolver.updateGoal(user, goal.id, { targetAmount: 60000 }, row!.version),
    ).resolves.toMatchObject({ targetAmount: 60000 });
  });
});
