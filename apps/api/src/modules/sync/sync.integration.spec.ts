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
import { RecurringMatchesService } from '../recurring-expenses/recurring-matches.service';
import { TransfersService } from '../transfers/transfers.service';
import { TranslationService } from '../translation/translation.service';
import { BudgetsService } from '../budgets/budgets.service';
import { ContactsService } from '../contacts/contacts.service';
import { GoalsResolver } from '../goals/goals.resolver';
import { GoalsService } from '../goals/goals.service';
import { CardInstallmentsService } from '../debts/card-installments.service';
import { ChargeScheduleService } from '../debts/charge-schedule.service';
import { DebtsService } from '../debts/debts.service';
import { LoansService } from '../debts/loans.service';
import { LenderPaymentsService } from '../debts/lender-payments.service';
import { InstallmentsReversalService } from '../debts/installments-reversal.service';
import { RecurringExpensesService } from '../recurring-expenses/recurring-expenses.service';
import { RecurringSuggestionsService } from '../recurring-expenses/suggestions/recurring-suggestions.service';
import {
  SyncChangesService,
  type SyncChangesPage,
} from './sync-changes.service';
import { SyncPushService, type SyncOp } from './sync-push.service';
import { SyncRetentionService } from './sync-retention.service';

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
        SyncRetentionService,
        TransactionsService,
        TransfersService,
        AccountsService,
        CategoriesService,
        DuplicatesService,
        RecurringExpensesService,
        RecurringMatchesService,
        DebtsService,
        LoansService,
        LenderPaymentsService,
        {
          provide: InstallmentsReversalService,
          useValue: { linkFor: jest.fn(), linkInstallmentMovements: jest.fn() },
        },
        CardInstallmentsService,
        ChargeScheduleService,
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

  it('suggests a charge with another amount for a payment and links it when the device accepts', async () => {
    const today = new Date();
    const due = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const expense = await prisma.recurringExpense.create({
      data: {
        userId,
        name: `Spotify ${Date.now()}`,
        kind: 'subscription',
        trackingMode: 'manual',
        frequency: 'monthly',
        startDate: due,
        amount: 129,
        currency: 'MXN',
        accountId,
        originalAmount: 7.99,
        originalCurrency: 'USD',
      },
    });
    // Marked paid by hand, without its expense.
    const occurrence = await prisma.recurringOccurrence.create({
      data: {
        recurringExpenseId: expense.id,
        dueDate: due,
        expectedAmount: 129,
        status: 'paid',
        paidAt: new Date(),
        matchedBy: 'manual',
      },
    });
    const charge = await prisma.transaction.create({
      data: {
        userId,
        accountId,
        type: 'expense',
        amount: 161.2,
        currency: 'MXN',
        txnDate: due,
        merchantName: `${expense.name} P1234`,
        source: 'imported',
      },
    });
    const matches = moduleRef.get(RecurringMatchesService);
    expect(await matches.suggest(userId, [charge.id])).toBe(1);
    const suggestion = await prisma.recurringMatchSuggestion.findFirstOrThrow({
      where: { occurrenceId: occurrence.id },
    });
    expect(suggestion).toMatchObject({ reason: 'currency', status: 'pending' });

    const page = await pullAll(null);
    expect(
      page.rows.some(
        (r) =>
          r.entity === 'RecurringMatchSuggestion' && r.id === suggestion.id,
      ),
    ).toBe(true);

    const [answer] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'RecurringMatchSuggestion',
        kind: 'accept',
        entityId: suggestion.id,
        baseVersion: suggestion.version,
      }),
    ]);
    expect(answer).toMatchObject({ status: 'APPLIED' });
    const linked = await prisma.recurringOccurrence.findUniqueOrThrow({
      where: { id: occurrence.id },
    });
    expect(linked).toMatchObject({ status: 'paid', transactionId: charge.id });
    expect(
      (
        await prisma.recurringMatchSuggestion.findUniqueOrThrow({
          where: { id: suggestion.id },
        })
      ).status,
    ).toBe('accepted');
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

  it("edits a purchase's installment offline and pulls the stored rows", async () => {
    const debtId = randomUUID();
    const chargeId = randomUUID();
    const results = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Debt',
        kind: 'create',
        entityId: debtId,
        args: {
          input: {
            name: 'Kueski',
            kind: 'loan',
            loanType: 'purchase_financing',
            principal: 600,
            interestMode: 'total_amount',
            totalToRepay: 600,
            installmentsTotal: 3,
            paymentFrequency: 'monthly',
            firstPaymentDate: '2027-03-10',
            startDate: '2027-03-01',
          },
        },
      }),
      op({
        entity: 'Debt',
        kind: 'addCharge',
        entityId: debtId,
        args: {
          chargeId,
          input: {
            debtId,
            date: '2027-03-02',
            description: 'Molino',
            principal: 300,
            installments: 2,
            destination: 'purchase',
          },
        },
      }),
      op({
        entity: 'DebtChargeInstallment',
        kind: 'update',
        entityId: `${chargeId}#2`,
        baseVersion: 1,
        args: { input: { amount: 180 } },
      }),
      op({
        entity: 'DebtCharge',
        kind: 'settle',
        entityId: chargeId,
        args: { input: { mode: 'total' } },
      }),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'APPLIED',
      'APPLIED',
      'APPLIED',
      'APPLIED',
    ]);
    const charge = await prisma.debtCharge.findUniqueOrThrow({
      where: { id: chargeId },
    });
    expect(Number(charge.totalToRepay)).toBe(330);
    const pulled = (await pullAll(null)).rows.filter(
      (r) => r.entity === 'DebtChargeInstallment' && r.id.startsWith(chargeId),
    );
    expect(
      pulled
        .map((r) => [r.id, Number((r.data as { amount: number }).amount)])
        .sort(),
    ).toEqual([
      [`${chargeId}#1`, 150],
      [`${chargeId}#2`, 180],
    ]);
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

  it('sends dates as ISO instants in UTC, whatever the column type', async () => {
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
            txnDate: '2026-11-01',
            description: 'Día 1',
          },
        },
      }),
    ]);
    const row = await changes.row(userId, 'Transaction', id);
    // txnDate is a DATE column; createdAt a timestamp without zone.
    expect(row?.data.txnDate).toBe('2026-11-01T00:00:00.000Z');
    expect(String(row?.data.createdAt)).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it("says nothing about another user's row, not even its version", async () => {
    const theirs = await prisma.goal.create({
      data: {
        userId: otherUserId,
        name: `Ajeno ${Date.now()}`,
        targetAmount: 100,
        currency: 'MXN',
      },
    });
    const [result] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: theirs.id,
        baseVersion: 0,
        args: { input: { name: 'Mío' } },
      }),
    ]);
    // As if it didn't exist: deleted from the user's point of view, no version.
    expect(result).toMatchObject({ status: 'CONFLICT', deleted: true });
    expect(result?.serverRow ?? null).toBeNull();
    expect(
      (await prisma.goal.findUniqueOrThrow({ where: { id: theirs.id } })).name,
    ).toBe(theirs.name);
  });

  it('applies two offline edits of the same row from one device without asking', async () => {
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Viaje ${Date.now()}`,
        targetAmount: 1000,
        currency: 'MXN',
      },
    });
    const base = (await changes.row(userId, 'Goal', goal.id))!;
    const results = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: goal.id,
        baseVersion: base.version,
        baseValues: base.data,
        args: { input: { name: `Viaje A ${Date.now()}` } },
      }),
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: goal.id,
        baseVersion: base.version,
        baseValues: base.data,
        args: { input: { targetAmount: 2000 } },
      }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['APPLIED', 'APPLIED']);
    expect(results[1]?.version).toBe(base.version + 2);
    // The same two edits from another device than the one that made the first: a conflict.
    const again = (await changes.row(userId, 'Goal', goal.id))!;
    await pushes.push(userId, 'device-1', [
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: goal.id,
        baseVersion: again.version,
        baseValues: again.data,
        args: { input: { name: `Viaje B ${Date.now()}` } },
      }),
    ]);
    const [other] = await pushes.push(userId, 'device-2', [
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: goal.id,
        baseVersion: again.version,
        baseValues: again.data,
        args: { input: { targetAmount: 3000 } },
      }),
    ]);
    expect(other?.status).toBe('CONFLICT');
  });

  it('runs a change once when the same push arrives twice at the same time', async () => {
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Fondo ${Date.now()}`,
        targetAmount: 1000,
        currency: 'MXN',
      },
    });
    const contribution = op({
      entity: 'Goal',
      kind: 'addContribution',
      entityId: goal.id,
      args: {
        input: { goalId: goal.id, amount: 100, date: '2026-11-20' },
        contributionId: randomUUID(),
      },
    });
    const both = await Promise.all([
      pushes.push(userId, 'device-1', [contribution]),
      pushes.push(userId, 'device-1', [contribution]),
    ]);
    expect(
      both
        .flat()
        .map((r) => r.status)
        .sort(),
    ).toEqual(expect.arrayContaining(['APPLIED']));
    expect(
      await prisma.goalContribution.count({ where: { goalId: goal.id } }),
    ).toBe(1);
    expect(
      Number(
        (await prisma.goal.findUniqueOrThrow({ where: { id: goal.id } }))
          .currentAmount,
      ),
    ).toBe(100);
  });

  it('restores a goal deleted on another device, with what it had saved, once', async () => {
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Bici ${Date.now()}`,
        targetAmount: 500,
        currentAmount: 120,
        currency: 'MXN',
      },
    });
    const mine = (await changes.row(userId, 'Goal', goal.id))!.data;
    await prisma.goal.delete({ where: { id: goal.id } });
    const newId = randomUUID();
    const restore = op({
      entity: 'Goal',
      kind: 'restore',
      entityId: goal.id,
      args: { row: mine, newId },
    });
    const [first] = await pushes.push(userId, 'device-1', [restore]);
    expect(first).toMatchObject({ status: 'APPLIED', realId: newId });
    const [resent] = await pushes.push(userId, 'device-1', [
      { ...restore, opId: randomUUID() },
    ]);
    expect(resent?.status).toBe('APPLIED');
    const back = await prisma.goal.findUniqueOrThrow({ where: { id: newId } });
    expect(Number(back.currentAmount)).toBe(120);
    expect(
      await prisma.goal.count({ where: { userId, name: goal.name } }),
    ).toBe(1);
  });

  it("sends a rule's movements again when it becomes private, without their text", async () => {
    const aliases = moduleRef.get(MerchantAliasesService);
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
            amount: 7,
            currency: 'MXN',
            txnDate: '2026-11-22',
            description: 'FARMACIA SECRETA',
          },
        },
      }),
    ]);
    const alias = await aliases.create(userId, {
      matchType: 'contains',
      pattern: 'farmacia secreta',
      displayName: 'Salud',
    } as never);
    const before = await pullAll(null);
    await aliases.update(userId, alias.id, {
      matchType: 'contains',
      pattern: 'farmacia secreta',
      displayName: 'Salud',
      isPrivate: true,
    } as never);
    const after = await pullAll(before.cursor);
    const movement = after.rows.find(
      (r) => r.entity === 'Transaction' && r.id === id,
    );
    expect(movement?.data).toMatchObject({
      description: null,
      privateHidden: true,
    });
  });

  it('makes a device that is behind the cleaned-up deletions download everything again', async () => {
    const first = await pullAll(null);
    const gone = await prisma.contact.create({
      data: { userId, name: `Borrado ${Date.now()}` },
    });
    await prisma.contact.delete({ where: { id: gone.id } });
    await prisma.syncTombstone.updateMany({
      where: { rowId: gone.id },
      data: { deletedAt: new Date('2020-01-01') },
    });
    await moduleRef.get(SyncRetentionService).run(new Date());
    expect(
      await prisma.syncTombstone.count({ where: { rowId: gone.id } }),
    ).toBe(0);
    const page = await changes.changes(userId, first.cursor, 50);
    expect(page.reset).toBe(true);
  });

  it('makes a device download everything again when another database took this one’s place', async () => {
    const first = await pullAll(null);
    const [{ id: before }] = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "databaseId"::text AS id FROM "SyncRetention" WHERE "id" = 1`;
    try {
      // What db:refresh-testing / db:promote do to the copy they swap in.
      await prisma.$executeRaw`
        UPDATE "SyncRetention" SET "databaseId" = gen_random_uuid() WHERE "id" = 1`;
      const page = await changes.changes(userId, first.cursor, 50);
      expect(page.reset).toBe(true);
      const again = await pullAll(null);
      expect(again.rows.some((r) => r.id === accountId)).toBe(true);
      expect((await changes.changes(userId, again.cursor, 50)).reset).toBe(
        false,
      );
    } finally {
      await prisma.$executeRaw`
        UPDATE "SyncRetention" SET "databaseId" = ${before}::uuid WHERE "id" = 1`;
    }
  });

  it('applies any number of offline edits of one row from one device without asking', async () => {
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Tres ${Date.now()}`,
        targetAmount: 1000,
        currency: 'MXN',
      },
    });
    const base = (await changes.row(userId, 'Goal', goal.id))!;
    const edit = (input: Record<string, unknown>) =>
      op({
        entity: 'Goal',
        kind: 'update',
        entityId: goal.id,
        baseVersion: base.version,
        baseValues: base.data,
        args: { input },
      });
    const results = await pushes.push(userId, 'device-1', [
      edit({ name: `Tres A ${Date.now()}` }),
      edit({ targetAmount: 2000 }),
      edit({ targetAmount: 3000 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'APPLIED',
      'APPLIED',
      'APPLIED',
    ]);
    expect(
      Number(
        (await prisma.goal.findUniqueOrThrow({ where: { id: goal.id } }))
          .targetAmount,
      ),
    ).toBe(3000);
  });

  it("sends a movement's attachments again when it becomes private, without their file names", async () => {
    const movement = await prisma.transaction.create({
      data: {
        userId,
        accountId,
        type: TransactionType.expense,
        amount: 9,
        balanceEffect: -9,
        currency: 'MXN',
        txnDate: new Date(),
        description: 'CLINICA',
        source: 'manual',
      },
    });
    await prisma.attachment.create({
      data: {
        transactionId: movement.id,
        fileName: 'ticket-clinica.jpg',
        fileType: 'image/jpeg',
      },
    });
    const before = await pullAll(null);
    await prisma.transaction.update({
      where: { id: movement.id },
      data: { isPrivate: true },
    });
    const after = await pullAll(before.cursor);
    const attachment = after.rows.find(
      (r) => r.entity === 'Attachment' && r.data.transactionId === movement.id,
    );
    expect(attachment?.data.fileName).toBeNull();
  });

  it('restores a reached goal reached', async () => {
    const goal = await prisma.goal.create({
      data: {
        userId,
        name: `Lograda ${Date.now()}`,
        targetAmount: 500,
        currentAmount: 500,
        currency: 'MXN',
      },
    });
    const mine = (await changes.row(userId, 'Goal', goal.id))!.data;
    await prisma.goal.delete({ where: { id: goal.id } });
    const newId = randomUUID();
    const [result] = await pushes.push(userId, 'device-1', [
      op({
        entity: 'Goal',
        kind: 'restore',
        entityId: goal.id,
        args: { row: mine, newId },
      }),
    ]);
    expect(result?.status).toBe('APPLIED');
    expect(
      Number(
        (await prisma.goal.findUniqueOrThrow({ where: { id: newId } }))
          .currentAmount,
      ),
    ).toBe(500);
  });
});
