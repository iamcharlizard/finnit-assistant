import { CategorySource, Prisma, TransactionType } from '@finnit/database';
import {
  aliasCategoryFor,
  ENTRY_CATEGORY_DAYS,
  favouriteCategory,
  sameMerchant,
} from '@finnit/rules/entry-suggestion';
import {
  merchantKey,
  ruleKey,
  rulePattern,
  ruleText,
} from '@finnit/rules/merchant';

import { addDays, localToday } from '../../common/utils/local-date.util';
import { PrismaService } from '../../services/prisma.service';
import { pickableCategoryWhere } from '../categories/category-scope';
import { CATEGORIZABLE_TYPES } from './categorizable';
import { aliasMatchSql } from './merchant-alias.sql';

type Db = PrismaService | Prisma.TransactionClient;

/** Past movements read when looking for a merchant's usual category. */
const SAMPLE_LIMIT = 500;

/** Where a category found for a typed name comes from. */
export type NameCategorySource = 'rule' | 'alias' | 'history';

/** Categorizations that count as the user's own (not pending, not the AI's). */
export const OWN_CATEGORY_SOURCES: Prisma.TransactionWhereInput['OR'] = [
  { categorySource: null },
  { categorySource: { in: [CategorySource.manual, CategorySource.rule] } },
];

/**
 * The longest word of a merchant's normalized text: a cheap SQL filter
 * before comparing keys ("OXXO GAS SUC 123" → "OXXO"). Null when none
 * is long enough to narrow anything.
 */
export function longestWord(text: string | null): string | null {
  const pattern = rulePattern(text);
  if (!pattern) return null;
  const words = pattern.split(/\s+/).filter((word) => word.length >= 3);
  return words.sort((a, b) => b.length - a.length)[0] ?? null;
}

/**
 * The category the user's own patterns give a name being typed (a new
 * expense or income, a merchant in an import): a learned merchant rule,
 * else the automatic name's category (its pattern, else its shown name),
 * else the clear favourite among the same merchant's categorized movements
 * of the last year (`type` narrows them; null = expenses and income).
 * Never AI. Null when nothing points to a category the user can pick.
 * The device answers the same with `@finnit/rules/entry-suggestion`.
 */
export async function categoryForName(
  prisma: Db,
  userId: string,
  name: string,
  type: TransactionType | null,
): Promise<{ categoryId: string; source: NameCategorySource } | null> {
  const text = name.trim();
  if (!text) return null;
  const found =
    (await fromRules(prisma, userId, text)) ??
    (await fromAliases(prisma, userId, text)) ??
    (await fromHistory(prisma, userId, text, type));
  if (!found) return null;
  const pickable = await prisma.category.findFirst({
    where: { id: found.categoryId, ...pickableCategoryWhere(userId) },
    select: { id: true },
  });
  return pickable ? found : null;
}

async function fromRules(prisma: Db, userId: string, text: string) {
  const key = ruleKey(text);
  if (!key) return null;
  const rules = await prisma.merchantRule.findMany({
    where: { userId },
    select: { pattern: true, categoryId: true },
    orderBy: [{ updatedAt: 'desc' }],
  });
  const rule = rules.find((r) => merchantKey(r.pattern) === key);
  return rule ? { categoryId: rule.categoryId, source: 'rule' as const } : null;
}

async function fromAliases(prisma: Db, userId: string, text: string) {
  // The pattern is matched in Postgres, like a movement's (regex included).
  const [byPattern] = await prisma.$queryRaw<{ categoryId: string | null }[]>`
    SELECT a."categoryId"
    FROM "MerchantAlias" a
    WHERE a."userId" = ${userId}
      AND a."active"
      AND btrim(a."pattern") <> ''
      AND ${aliasMatchSql(Prisma.sql`a."matchType"`, Prisma.sql`${text}::text`, Prisma.sql`a."pattern"`)}
    ORDER BY a."isProtected" DESC, a."priority" DESC, a."createdAt" DESC, a."id" DESC
    LIMIT 1`;
  if (byPattern) {
    return byPattern.categoryId
      ? { categoryId: byPattern.categoryId, source: 'alias' as const }
      : null;
  }
  const named = await prisma.merchantAlias.findMany({
    where: { userId, active: true, categoryId: { not: null } },
    select: {
      id: true,
      matchType: true,
      pattern: true,
      active: true,
      isProtected: true,
      priority: true,
      createdAt: true,
      categoryId: true,
      displayName: true,
    },
  });
  // Only the shown name is left to compare (the patterns didn't match).
  const categoryId = aliasCategoryFor(
    named.map((a) => ({
      ...a,
      matchType: 'regex',
      createdAt: a.createdAt.toISOString(),
    })),
    text,
  );
  return categoryId ? { categoryId, source: 'alias' as const } : null;
}

async function fromHistory(
  prisma: Db,
  userId: string,
  text: string,
  type: TransactionType | null,
) {
  const word = longestWord(text);
  if (!word) return null;
  const contains = { contains: word, mode: 'insensitive' as const };
  const samples = await prisma.transaction.findMany({
    where: {
      userId,
      type: type ?? { in: CATEGORIZABLE_TYPES },
      categoryId: { not: null },
      cancelledAt: null,
      txnDate: { gte: addDays(localToday(), -ENTRY_CATEGORY_DAYS) },
      AND: [
        { OR: OWN_CATEGORY_SOURCES },
        { OR: [{ merchantName: contains }, { description: contains }] },
      ],
    },
    select: { merchantName: true, description: true, categoryId: true },
    orderBy: { txnDate: 'desc' },
    take: SAMPLE_LIMIT,
  });
  const categoryId = favouriteCategory(
    sameMerchant(samples, text, ruleText).map((row) => row.categoryId!),
  );
  return categoryId ? { categoryId, source: 'history' as const } : null;
}
