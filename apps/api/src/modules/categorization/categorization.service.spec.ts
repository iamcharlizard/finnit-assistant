import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import {
  AiFeatureKey,
  CategorySource,
  Prisma,
  TransactionSource,
  TransactionType,
} from '@finnit/database';
import { PrismaService } from '../../services/prisma.service';
import {
  NotFoundError,
  ValidationError,
} from '../../common/exceptions/graphql-error.exception';
import {
  AiFeatureDisabledError,
  AiModelsService,
} from '../ai/ai-models.service';
import { CategorizationService } from './categorization.service';
import { MerchantRulesService } from './merchant-rules.service';
import { MerchantAliasesService } from './merchant-aliases.service';

const userId = 'user-1';

const row = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  userId,
  accountId: 'acc-1',
  categoryId: null,
  type: TransactionType.expense,
  amount: new Prisma.Decimal(100),
  currency: 'MXN',
  txnDate: new Date('2026-10-01'),
  description: null,
  merchantName: `MERCHANT ${id}`,
  isPending: false,
  isRecurringInstance: false,
  source: TransactionSource.imported,
  externalId: null,
  aliasId: null,
  aliasName: null,
  isPrivate: false,
  categorySource: null,
  suggestedCategoryId: null,
  suggestedBy: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  account: { id: 'acc-1', name: 'Card 1234', balanceCurrent: 5000 },
  category: null,
  attachments: [],
  alias: null,
  suggestedCategory: null,
  ...overrides,
});

const categories = [
  {
    id: 'food',
    parentId: null,
    name: 'Food',
    translations: [{ locale: 'es', name: 'Comida' }],
  },
  {
    id: 'coffee',
    parentId: 'food',
    name: 'Coffee',
    translations: [{ locale: 'es', name: 'Café' }],
  },
  { id: 'gifts', parentId: null, name: 'Gifts', translations: [] },
];

describe('CategorizationService', () => {
  let prisma: DeepMockProxy<PrismaService>;
  let tx: DeepMockProxy<Prisma.TransactionClient>;
  let rules: DeepMockProxy<MerchantRulesService>;
  let ai: DeepMockProxy<AiModelsService>;
  let aliases: DeepMockProxy<MerchantAliasesService>;
  let service: CategorizationService;

  beforeEach(() => {
    prisma = mockDeep<PrismaService>();
    tx = mockDeep<Prisma.TransactionClient>();
    rules = mockDeep<MerchantRulesService>();
    ai = mockDeep<AiModelsService>();
    aliases = mockDeep<MerchantAliasesService>();
    prisma.$transaction.mockImplementation((arg: unknown) =>
      typeof arg === 'function'
        ? Promise.resolve((arg as (c: unknown) => unknown)(tx))
        : Promise.all(arg as Promise<unknown>[]),
    );
    rules.match.mockResolvedValue(new Map());
    prisma.category.findMany.mockResolvedValue(categories as never);
    service = new CategorizationService(prisma, rules, ai, aliases);
  });

  describe('categorizeTransactions', () => {
    beforeEach(() => {
      prisma.category.findFirst.mockResolvedValue({ id: 'coffee' } as never);
      tx.transaction.findMany.mockResolvedValue([
        { id: 't1', merchantName: 'STARBUCKS 123', description: null },
        { id: 't2', merchantName: null, description: 'Starbucks Reforma' },
      ] as never);
      tx.transaction.updateMany.mockResolvedValue({ count: 2 });
    });

    it("updates only the user's movements, as manual, and clears suggestions", async () => {
      const count = await service.categorize(
        userId,
        ['t1', 't2', 't1', 'someone-elses'],
        'coffee',
      );

      expect(count).toBe(2);
      expect(tx.transaction.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['t1', 't2', 'someone-elses'] }, userId },
        select: {
          id: true,
          merchantName: true,
          description: true,
          isPrivate: true,
          alias: { select: { isPrivate: true, isProtected: true } },
        },
      });
      expect(tx.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['t1', 't2'] }, userId },
        data: {
          categoryId: 'coffee',
          categorySource: CategorySource.manual,
          suggestedCategoryId: null,
          suggestedBy: null,
        },
      });
    });

    it('learns a merchant rule per merchant by default', async () => {
      await service.categorize(userId, ['t1', 't2'], 'coffee');
      expect(rules.learn).toHaveBeenCalledWith(tx, userId, [
        { text: 'STARBUCKS 123', categoryId: 'coffee' },
        { text: 'Starbucks Reforma', categoryId: 'coffee' },
      ]);
    });

    it("never learns a rule from a private movement's bank text", async () => {
      tx.transaction.findMany.mockResolvedValue([
        {
          id: 't1',
          merchantName: 'STARBUCKS 123',
          description: null,
          isPrivate: true,
          alias: null,
        },
        {
          id: 't2',
          merchantName: 'CLINICA X',
          description: null,
          isPrivate: false,
          alias: { isPrivate: false, isProtected: true },
        },
        {
          id: 't3',
          merchantName: 'OXXO',
          description: null,
          isPrivate: false,
          alias: null,
        },
      ] as never);
      await service.categorize(userId, ['t1', 't2', 't3'], 'coffee');
      expect(rules.learn).toHaveBeenCalledWith(tx, userId, [
        { text: 'OXXO', categoryId: 'coffee' },
      ]);
    });

    it('does not learn when createRule is false', async () => {
      await service.categorize(userId, ['t1'], 'coffee', false);
      expect(rules.learn).not.toHaveBeenCalled();
    });

    it("rejects a category the user can't use", async () => {
      prisma.category.findFirst.mockResolvedValue(null);
      await expect(service.categorize(userId, ['t1'], 'x')).rejects.toThrow(
        NotFoundError,
      );
      expect(prisma.category.findFirst).toHaveBeenCalledWith({
        where: { id: 'x', OR: [{ userId }, { userId: null, isDefault: true }] },
        select: { id: true },
      });
    });

    it('accepts at most 500 movements', async () => {
      const ids = Array.from({ length: 501 }, (_, i) => `t${i}`);
      await expect(service.categorize(userId, ids, 'coffee')).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('suggestTransactionCategories', () => {
    const t1 = row('t1', { merchantName: 'STARBUCKS 123' });
    const t2 = row('t2', { merchantName: 'CAFE PUNTA DEL CIELO' });
    const t3 = row('t3', {
      merchantName: 'LIVERPOOL SECRETO',
      isPrivate: true,
      aliasName: 'Regalo',
    });
    const done = row('t4', { categoryId: 'food' });
    const transfer = row('t5', { type: TransactionType.transfer });

    beforeEach(() => {
      prisma.transaction.findMany.mockResolvedValue([
        t1,
        t2,
        t3,
        done,
        transfer,
      ] as never);
      prisma.transaction.updateMany.mockResolvedValue({ count: 1 });
      rules.match.mockResolvedValue(
        new Map([['STARBUCKS 123', { ruleId: 'r1', categoryId: 'coffee' }]]),
      );
    });

    it('uses rules first and sends the rest to the AI in one call', async () => {
      ai.extractFromText.mockResolvedValue({
        model: {} as never,
        data: {
          items: [
            { ref: 't1', categoryRef: 'c2' },
            { ref: 't2', categoryRef: 'c3' },
          ],
        },
      });

      const result = await service.suggest(userId, [
        't1',
        't2',
        't3',
        't4',
        't5',
      ]);

      expect(ai.extractFromText).toHaveBeenCalledTimes(1);
      const [request, options] = ai.extractFromText.mock.calls[0];
      expect(options).toEqual({
        feature: AiFeatureKey.transaction_categorization,
      });
      const sent = JSON.parse(request.text) as {
        movements: unknown[];
        categories: unknown[];
      };
      // Only movements without a rule, already categorized or transfers skipped;
      // the private one goes with its display name, never the original.
      expect(sent.movements).toEqual([
        {
          ref: 't1',
          text: 'CAFE PUNTA DEL CIELO',
          amount: 100,
          type: 'expense',
        },
        { ref: 't2', text: 'Regalo', amount: 100, type: 'expense' },
      ]);
      expect(request.text).not.toContain('LIVERPOOL');
      expect(request.text).not.toContain('Card 1234');
      expect(request.text).not.toContain('5000');
      expect(sent.categories).toEqual([
        { ref: 'c1', name: 'Comida' },
        { ref: 'c2', name: 'Comida > Café' },
        { ref: 'c3', name: 'Gifts' },
      ]);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 't1', userId, categoryId: null },
        data: {
          suggestedCategoryId: 'coffee',
          suggestedBy: CategorySource.rule,
        },
      });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 't2', userId, categoryId: null },
        data: { suggestedCategoryId: 'coffee', suggestedBy: CategorySource.ai },
      });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 't3', userId, categoryId: null },
        data: { suggestedCategoryId: 'gifts', suggestedBy: CategorySource.ai },
      });
      expect(prisma.transaction.updateMany).toHaveBeenCalledTimes(3);
      expect(result.map((t) => t.id)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    });

    it('ignores AI answers with unknown refs or categories', async () => {
      ai.extractFromText.mockResolvedValue({
        model: {} as never,
        data: {
          items: [
            { ref: 't1', categoryRef: 'not-a-category' },
            { ref: 't9', categoryRef: 'c1' },
            { ref: 't2', categoryRef: 'other-users-category-id' },
            'garbage',
          ],
        },
      });

      await service.suggest(userId, ['t1', 't2', 't3']);

      // Only the rule suggestion is stored.
      expect(prisma.transaction.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 't1', userId, categoryId: null },
        }),
      );
    });

    it('without AI it still returns the rule suggestions', async () => {
      ai.extractFromText.mockRejectedValue(
        new AiFeatureDisabledError(AiFeatureKey.transaction_categorization),
      );

      const result = await service.suggest(userId, ['t1', 't2']);

      expect(result).toHaveLength(5);
      expect(prisma.transaction.updateMany).toHaveBeenCalledTimes(1);
    });

    it('does not call the AI when every movement has a rule', async () => {
      prisma.transaction.findMany.mockResolvedValue([t1] as never);
      await service.suggest(userId, ['t1']);
      expect(ai.extractFromText).not.toHaveBeenCalled();
    });

    it("only loads the user's movements", async () => {
      prisma.transaction.findMany.mockResolvedValue([]);
      await expect(service.suggest(userId, ['x'])).resolves.toEqual([]);
      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['x'] }, userId } }),
      );
    });

    it('accepts at most 100 movements', async () => {
      const ids = Array.from({ length: 101 }, (_, i) => `t${i}`);
      await expect(service.suggest(userId, ids)).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('accept / reject', () => {
    it('applies the suggestion with its source and learns the rule', async () => {
      tx.transaction.findMany.mockResolvedValue([
        {
          id: 't1',
          merchantName: 'STARBUCKS',
          description: null,
          suggestedCategoryId: 'coffee',
        },
      ] as never);
      tx.$executeRaw.mockResolvedValue(1);

      await expect(service.accept(userId, ['t1', 't2'])).resolves.toBe(1);

      expect(tx.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ['t1', 't2'] },
            userId,
            suggestedCategoryId: { not: null },
          },
        }),
      );
      const sql = tx.$executeRaw.mock.calls[0] as unknown as [
        TemplateStringsArray,
        ...unknown[],
      ];
      expect(sql[0].join('?')).toContain(
        '"categorySource" = COALESCE("suggestedBy"',
      );
      expect(sql.slice(1)).toEqual([userId, ['t1']]);
      expect(rules.learn).toHaveBeenCalledWith(tx, userId, [
        { text: 'STARBUCKS', categoryId: 'coffee' },
      ]);
    });

    it('accepting nothing pending changes nothing', async () => {
      tx.transaction.findMany.mockResolvedValue([]);
      await expect(service.accept(userId, ['t1'])).resolves.toBe(0);
      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(rules.learn).not.toHaveBeenCalled();
    });

    it("rejecting clears only the user's pending suggestions", async () => {
      prisma.transaction.updateMany.mockResolvedValue({ count: 2 });
      await expect(service.reject(userId, ['t1', 't2'])).resolves.toBe(2);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['t1', 't2'] },
          userId,
          suggestedCategoryId: { not: null },
        },
        data: { suggestedCategoryId: null, suggestedBy: null },
      });
    });
  });

  describe('suggestUncategorized', () => {
    it('asks for suggestions in batches of 100 and counts the ones that got one', async () => {
      prisma.transaction.findMany.mockResolvedValueOnce(
        Array.from({ length: 150 }, (_, i) => ({ id: `t${i}` })) as never,
      );
      const suggest = jest.spyOn(service, 'suggest').mockImplementation(
        async (_user, ids) =>
          ids.map((id, i) => ({
            id,
            suggestedCategory: i % 2 === 0 ? { id: 'c1' } : null,
          })) as never,
      );

      await expect(service.suggestUncategorized('user-1')).resolves.toBe(75);
      expect(suggest.mock.calls.map(([, ids]) => ids.length)).toEqual([
        100, 50,
      ]);
      expect(prisma.transaction.findMany.mock.calls[0][0]).toMatchObject({
        where: {
          userId: 'user-1',
          categoryId: null,
          suggestedCategoryId: null,
        },
        take: 300,
      });
    });
  });

  describe('autoCategorize', () => {
    const pending = [
      {
        id: 'r1',
        type: TransactionType.expense,
        merchantName: 'OXXO GAS 12',
        description: null,
      },
      {
        id: 'a1',
        type: TransactionType.expense,
        merchantName: 'NETFLIX',
        description: null,
      },
      {
        id: 'h1',
        type: TransactionType.expense,
        merchantName: 'UBER TRIP',
        description: null,
      },
      {
        id: 'n1',
        type: TransactionType.expense,
        merchantName: 'UNKNOWN SHOP',
        description: null,
      },
    ];

    it('uses rules, then aliases, then the history, and counts what is left', async () => {
      prisma.transaction.findMany
        // the uncategorized movements
        .mockResolvedValueOnce(pending as never)
        // still uncategorized after the rules
        .mockResolvedValueOnce([
          { id: 'a1' },
          { id: 'h1' },
          { id: 'n1' },
        ] as never)
        // after the aliases (NETFLIX got its alias's category)
        .mockResolvedValueOnce([{ id: 'h1' }, { id: 'n1' }] as never)
        // past categorizations
        .mockResolvedValueOnce([
          {
            type: TransactionType.expense,
            merchantName: 'UBER TRIP 991',
            description: null,
            categoryId: 'transport',
          },
          {
            type: TransactionType.expense,
            merchantName: 'Uber Trip',
            description: null,
            categoryId: 'transport',
          },
        ] as never);
      rules.match.mockResolvedValue(
        new Map([['OXXO GAS 12', { ruleId: 'rule-1', categoryId: 'fuel' }]]),
      );
      prisma.transaction.updateMany.mockResolvedValue({ count: 1 });
      prisma.transaction.count.mockResolvedValue(1);

      await expect(service.autoCategorize(userId)).resolves.toEqual({
        categorized: 3,
        remaining: 1,
      });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['r1'] }, categoryId: null },
        data: expect.objectContaining({
          categoryId: 'fuel',
          categorySource: CategorySource.rule,
        }),
      });
      expect(aliases.applyTo).toHaveBeenCalledWith(userId, ['a1', 'h1', 'n1']);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['h1'] }, categoryId: null },
        data: expect.objectContaining({ categoryId: 'transport' }),
      });
      expect(ai.extractFromText).not.toHaveBeenCalled();
    });

    it('does nothing when every movement has a category', async () => {
      prisma.transaction.findMany.mockResolvedValueOnce([] as never);
      prisma.transaction.count.mockResolvedValue(0);
      await expect(service.autoCategorize(userId)).resolves.toEqual({
        categorized: 0,
        remaining: 0,
      });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('similarCategory', () => {
    const movement = (overrides: Record<string, unknown> = {}) =>
      ({
        id: 't-1',
        type: TransactionType.expense,
        merchantName: 'OXXO GAS SUC 123',
        description: null,
        alias: null,
        ...overrides,
      }) as never;
    const sample = (categoryId: string, merchantName = 'OXXO GAS SUC 123') =>
      ({
        type: TransactionType.expense,
        merchantName,
        description: null,
        categoryId,
      }) as never;

    it("throws for a movement that is not the user's", async () => {
      prisma.transaction.findFirst.mockResolvedValue(null);
      await expect(service.similarCategory(userId, 't-x')).rejects.toThrow(
        NotFoundError,
      );
    });

    it('is null for transfers and adjustments', async () => {
      prisma.transaction.findFirst.mockResolvedValue(
        movement({ type: TransactionType.transfer }),
      );
      expect(await service.similarCategory(userId, 't-1')).toBeNull();
      expect(rules.categoryFor).not.toHaveBeenCalled();
    });

    it('prefers a learned merchant rule', async () => {
      prisma.transaction.findFirst.mockResolvedValue(movement());
      rules.categoryFor.mockResolvedValue('food');
      expect(await service.similarCategory(userId, 't-1')).toEqual({
        categoryId: 'food',
        source: 'rule',
        count: 0,
      });
      expect(prisma.transaction.findMany).not.toHaveBeenCalled();
    });

    it("then the automatic name's category (only when the rule is on)", async () => {
      rules.categoryFor.mockResolvedValue(null);
      prisma.transaction.findFirst.mockResolvedValue(
        movement({ alias: { categoryId: 'gifts', active: true } }),
      );
      expect(await service.similarCategory(userId, 't-1')).toMatchObject({
        categoryId: 'gifts',
        source: 'automatic_name',
      });

      prisma.transaction.findFirst.mockResolvedValue(
        movement({ alias: { categoryId: 'gifts', active: false } }),
      );
      prisma.transaction.findMany.mockResolvedValue([]);
      expect(await service.similarCategory(userId, 't-1')).toBeNull();
    });

    it("then the same merchant's clear favourite, leaving the movement out", async () => {
      rules.categoryFor.mockResolvedValue(null);
      prisma.transaction.findFirst.mockResolvedValue(movement());
      prisma.transaction.findMany.mockResolvedValue([
        sample('food'),
        sample('food'),
        sample('food'),
        sample('gifts'),
        // Another merchant sharing the word doesn't count.
        sample('gifts', 'OXXO TIENDA'),
        sample('gifts', 'OXXO TIENDA'),
      ]);
      expect(await service.similarCategory(userId, 't-1')).toEqual({
        categoryId: 'food',
        source: 'history',
        count: 3,
      });
      const where = prisma.transaction.findMany.mock.calls[0][0]?.where;
      expect(where).toMatchObject({
        userId,
        id: { not: 't-1' },
        type: TransactionType.expense,
        categoryId: { not: null },
      });
      expect(JSON.stringify(where)).toContain('"contains":"OXXO"');
    });

    it('is null without a clear favourite (a tie)', async () => {
      rules.categoryFor.mockResolvedValue(null);
      prisma.transaction.findFirst.mockResolvedValue(movement());
      prisma.transaction.findMany.mockResolvedValue([
        sample('food'),
        sample('gifts'),
      ]);
      expect(await service.similarCategory(userId, 't-1')).toBeNull();
    });
  });

  describe('suggestCategoryWithAi', () => {
    const answer = (categoryRef: string) =>
      ai.extractFromText.mockResolvedValue({
        model: {} as never,
        data: { items: [{ ref: 't1', categoryRef }] },
      });
    const sentText = () =>
      (
        JSON.parse(ai.extractFromText.mock.calls[0][0].text) as {
          movements: { text: string; amount: number }[];
        }
      ).movements[0];

    it('uses the typed name and the amount, and saves nothing', async () => {
      prisma.transaction.findMany.mockResolvedValue([
        row('t1', { merchantName: 'KSK*VID 231020', amount: 99 }),
      ] as never);
      answer('c2');
      expect(
        await service.suggestCategoryWithAi(userId, 't1', ' Netflix ', false),
      ).toEqual({ categoryId: 'coffee', aiUnavailable: false });
      expect(sentText()).toMatchObject({ text: 'Netflix', amount: 99 });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('without a name, sends the bank text (even of a private one)', async () => {
      prisma.transaction.findMany.mockResolvedValue([
        row('t1', { merchantName: 'FARMACIA GDL', isPrivate: true }),
      ] as never);
      answer('c1');
      await service.suggestCategoryWithAi(userId, 't1', '', false);
      expect(sentText().text).toBe('FARMACIA GDL');
    });

    it('never sends the bank text of a locked protected rule', async () => {
      prisma.transaction.findMany.mockResolvedValue([
        row('t1', {
          merchantName: 'SECRETO 123',
          aliasId: 'a1',
          alias: {
            id: 'a1',
            displayName: 'Suscripción',
            isPrivate: true,
            isProtected: true,
            pattern: 'SECRETO',
          },
        }),
      ] as never);
      answer('c1');
      await service.suggestCategoryWithAi(userId, 't1', null, false);
      expect(sentText().text).toBe('Suscripción');
    });

    it('reports an AI that is off; rejects transfers and unknown ids', async () => {
      prisma.transaction.findMany.mockResolvedValue([row('t1')] as never);
      ai.extractFromText.mockRejectedValue(
        new AiFeatureDisabledError(AiFeatureKey.transaction_categorization),
      );
      expect(
        await service.suggestCategoryWithAi(userId, 't1', 'x', false),
      ).toEqual({ categoryId: null, aiUnavailable: true });

      prisma.transaction.findMany.mockResolvedValue([
        row('t1', { type: TransactionType.transfer }),
      ] as never);
      await expect(
        service.suggestCategoryWithAi(userId, 't1', 'x', false),
      ).rejects.toThrow(ValidationError);

      prisma.transaction.findMany.mockResolvedValue([]);
      await expect(
        service.suggestCategoryWithAi(userId, 'nope', 'x', false),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('aiCategoryForName', () => {
    it('asks the categorization feature for a typed name', async () => {
      ai.extractFromText.mockResolvedValue({
        model: {} as never,
        data: { items: [{ ref: 't1', categoryRef: 'c2' }] },
      });
      expect(
        await service.aiCategoryForName(
          userId,
          ' Starbucks ',
          85,
          TransactionType.expense,
        ),
      ).toBe('coffee');
      const [request, options] = ai.extractFromText.mock.calls[0];
      expect(options).toEqual({
        feature: AiFeatureKey.transaction_categorization,
      });
      expect(
        (JSON.parse(request.text) as { movements: unknown[] }).movements[0],
      ).toMatchObject({ text: 'Starbucks', amount: 85, type: 'expense' });
    });

    it('answers null when the AI is off or fails', async () => {
      ai.extractFromText.mockRejectedValueOnce(
        new AiFeatureDisabledError(AiFeatureKey.transaction_categorization),
      );
      ai.extractFromText.mockRejectedValueOnce(new Error('timeout'));
      for (let i = 0; i < 2; i++) {
        expect(
          await service.aiCategoryForName(
            userId,
            'Starbucks',
            0,
            TransactionType.expense,
          ),
        ).toBeNull();
      }
    });
  });
});
