/**
 * Categories, contacts, automatic names and merchant rules changed on the
 * device, as the API's services leave them. An automatic name is applied
 * to the movements here at once with the same matching as the API's SQL
 * (`@finnit/rules/alias-match`); movements whose text the device doesn't
 * keep (private ones) get theirs when the server answers.
 */
import { opLabel, type OpLabel } from '../labels';
import { originalText, pickAlias, type AliasCandidate } from '@finnit/rules/alias-match';
import { ruleKey } from '@finnit/rules/merchant';

import { Draft, readerOf, type Reader, type Row } from '../draft';
import { recordChange } from '../engine';
import type { LocalContext, RootResolver } from '../local-graphql';
import { mapAliases, ownCategory, categoryReferences, textHidden, userMovements, validateAlias } from '../resolvers/catalog';
import { LocalNotFoundError } from '../resolvers/debts';
import { categoryIndex, num } from '../resolvers/finance';
import { LocalRuleError } from '../resolvers/recurring';
import type { RowData } from '../types';
import { clockOf, needs } from './recurring';

type Input = Record<string, unknown>;

const STYLE_KEY = /^[a-z][a-z0-9_]{0,31}$/;
const CONTACT_NAME_MAX = 120;
const MAX_ALIASES_PER_USER = 200;

async function record(
  ctx: LocalContext,
  draft: Draft,
  change: { entity: string; kind: string; entityId: string; args: Input | null; label: OpLabel; dependsOn: unknown[]; versioned?: boolean },
) {
  await recordChange(ctx.store, clockOf(ctx), {
    entity: change.entity,
    kind: change.kind,
    entityId: change.entityId,
    args: change.args,
    base: change.versioned ? await ctx.store.getBase(change.entity, change.entityId) : null,
    effects: draft.effects,
    label: change.label,
    dependsOn: needs(...change.dependsOn),
  });
}

// ── Automatic names on movements ─────────────────────────────────────────

const candidate = (a: Row): AliasCandidate & { categoryId: string | null } => ({
  id: a.id,
  matchType: String(a.matchType ?? 'contains'),
  pattern: String(a.pattern ?? ''),
  active: a.active === undefined ? true : Boolean(a.active),
  isProtected: Boolean(a.isProtected),
  priority: num(a.priority),
  createdAt: String(a.createdAt ?? ''),
  categoryId: (a.categoryId as string | null | undefined) ?? null,
});

/**
 * Whether the device can match a rule itself: it has its text (a private
 * or protected rule's comes without it, and an empty text would match
 * every movement) and it isn't a regular expression (Postgres's, not
 * JavaScript's; the server applies those when it syncs).
 */
const matchableHere = (a: AliasCandidate) => a.pattern.trim().length > 0 && a.matchType !== 'regex';

/**
 * The API's recompute: each movement points at the alias that names it now;
 * one without a category (expense or income) takes the alias's, as `rule`.
 */
export async function applyAliases(reader: Reader, ctx: LocalContext, draft: Draft, movements?: Row[]) {
  const rows = await reader.list('MerchantAlias', { userId: ctx.userId });
  const aliases = rows.map(candidate).filter(matchableHere);
  // Rules the device can't evaluate (a private rule's text isn't here; a
  // regular expression is the server's): their movements keep them.
  const serverOnly = new Set(rows.map(candidate).filter((a) => !matchableHere(a)).map((a) => a.id));
  for (const t of movements ?? (await userMovements(reader, ctx))) {
    if (textHidden(t)) continue;
    if (t.aliasId && serverOnly.has(String(t.aliasId))) continue;
    const alias = pickAlias(aliases, originalText(t as never));
    const aliasId = alias?.id ?? null;
    const takesCategory = !t.categoryId && Boolean(alias?.categoryId) && (t.type === 'expense' || t.type === 'income');
    if (aliasId === ((t.aliasId as string | null | undefined) ?? null) && !takesCategory) continue;
    draft.patch('Transaction', t.id, {
      aliasId,
      ...(takesCategory && { categoryId: alias!.categoryId, categorySource: 'rule', suggestedCategoryId: null, suggestedBy: null }),
    });
  }
}

/**
 * What a new movement gets before the server sees it: its automatic name,
 * and without a category, the merchant rule's (then the alias's).
 */
export async function autoNameAndCategory(ctx: LocalContext, row: RowData & { id: string }): Promise<RowData> {
  const reader = readerOf(ctx);
  const set: RowData = {};
  if (!row.categoryId) {
    const key = ruleKey(((row.merchantName as string | null) ?? '').trim() || ((row.description as string | null) ?? '').trim() || null);
    if (key) {
      const rules = (await reader.list('MerchantRule', { userId: ctx.userId })).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      const rule = rules.find((r) => String(r.pattern).replace(/\s+/g, '') === key);
      if (rule) Object.assign(set, { categoryId: rule.categoryId, categorySource: 'rule' });
    }
  }
  const aliases = (await reader.list('MerchantAlias', { userId: ctx.userId })).map(candidate).filter(matchableHere);
  const alias = pickAlias(aliases, originalText(row as never));
  if (alias) {
    set.aliasId = alias.id;
    if (!row.categoryId && !set.categoryId && alias.categoryId && (row.type === 'expense' || row.type === 'income')) {
      Object.assign(set, { categoryId: alias.categoryId, categorySource: 'rule' });
    }
  }
  return set;
}

// ── Categories ───────────────────────────────────────────────────────────

function assertStyle(input: Input) {
  for (const value of [input.icon, input.color]) {
    if (value !== null && value !== undefined && !STYLE_KEY.test(String(value))) throw new LocalRuleError('Unknown icon or color');
  }
}

async function assertNameAvailable(ctx: LocalContext, reader: Reader, name: string, excludeId?: string) {
  const index = await categoryIndex(ctx);
  const wanted = name.trim().toLowerCase();
  const translations = await reader.list('CategoryTranslation');
  const taken = [...index.values()].some(
    (c) =>
      c.id !== excludeId &&
      (c.originalName.toLowerCase() === wanted ||
        translations.some((t) => t.categoryId === c.id && String(t.name).toLowerCase() === wanted)),
  );
  if (taken) throw new LocalRuleError('A category with this name already exists');
}

async function rootParent(ctx: LocalContext, parentId: string) {
  const parent = (await categoryIndex(ctx)).get(parentId);
  if (!parent) throw new LocalNotFoundError('Parent category not found');
  if (parent.parentId) throw new LocalRuleError('Subcategories go under a main category (two levels at most)');
  return parent;
}

const hiddenId = (ctx: LocalContext, categoryId: string) => `${ctx.userId}:${categoryId}`;

export const catalogCommands: Record<string, RootResolver> = {
  async createCategory(args, ctx) {
    const input = args.input as Input;
    const name = String(input.name ?? '').trim();
    if (!name) throw new LocalRuleError('Category name is required');
    assertStyle(input);
    const draft = new Draft(ctx);
    const parent = input.parentId ? await rootParent(ctx, String(input.parentId)) : null;
    await assertNameAvailable(ctx, draft, name);
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    // The server translates the name; the device shows it as typed.
    draft.put('Category', id, {
      id,
      userId: ctx.userId,
      parentId: parent?.id ?? null,
      name,
      key: null,
      kind: parent?.kind ?? input.kind ?? 'expense',
      icon: input.icon ?? null,
      color: input.color ?? null,
      sortOrder: input.sortOrder ?? null,
      excludeFromTotals: Boolean(parent?.excludeFromTotals || input.excludeFromTotals),
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      version: 1,
    });
    await record(ctx, draft, { entity: 'Category', kind: 'create', entityId: id, args: { input }, label: opLabel('newCategory', { name }), dependsOn: [parent?.id] });
    return (await categoryIndex(ctx)).get(id);
  },

  async updateCategory(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const existing = await ownCategory(ctx, id, 'changed');
    assertStyle(input);
    const set: RowData = { updatedAt: ctx.now.toISOString() };
    const typed = typeof input.name === 'string' ? input.name.trim() : undefined;
    if (input.name !== undefined && !typed) throw new LocalRuleError('Category name is required');
    const translations = await draft.list('CategoryTranslation', { categoryId: id });
    const current = new Set([existing.originalName, ...translations.map((t) => String(t.name))]);
    if (typed && !current.has(typed)) {
      await assertNameAvailable(ctx, draft, typed, id);
      set.name = typed;
      // Shown as typed in every language until the server translates it.
      for (const t of translations) draft.patch('CategoryTranslation', t.id, { name: typed });
    }
    let parentId = existing.parentId;
    let kind = existing.kind;
    let excludeFromTotals = input.excludeFromTotals === undefined || input.excludeFromTotals === null ? existing.excludeFromTotals : Boolean(input.excludeFromTotals);
    if (input.parentId !== undefined) {
      if (input.parentId === id) throw new LocalRuleError('Category cannot be its own parent');
      if (input.parentId) {
        if (existing.children.length > 0) throw new LocalRuleError('A category with subcategories cannot become a subcategory');
        const parent = await rootParent(ctx, String(input.parentId));
        parentId = parent.id;
        kind = parent.kind;
        if (parent.excludeFromTotals) excludeFromTotals = true;
      } else {
        parentId = null;
      }
    }
    if (input.kind && input.kind !== kind) {
      if (parentId) throw new LocalRuleError("A subcategory has its parent's kind; change the parent instead");
      kind = String(input.kind);
    }
    Object.assign(set, { parentId, kind, excludeFromTotals });
    for (const field of ['icon', 'color', 'sortOrder'] as const) if (input[field] !== undefined) set[field] = input[field];
    draft.patch('Category', id, set);
    // Its subcategories follow its kind and whether it counts in totals.
    for (const child of existing.children) {
      if (child.userId !== ctx.userId) continue;
      const childSet: RowData = {};
      if (kind !== existing.kind) childSet.kind = kind;
      if (excludeFromTotals !== existing.excludeFromTotals) childSet.excludeFromTotals = excludeFromTotals;
      if (Object.keys(childSet).length > 0) draft.patch('Category', child.id, childSet);
    }
    await record(ctx, draft, {
      entity: 'Category',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('categoryEdited', { name: String(set.name ?? existing.name) }),
      dependsOn: [id, input.parentId],
      versioned: true,
    });
    return (await categoryIndex(ctx)).get(id);
  },

  async deleteCategory(args, ctx) {
    const id = String(args.id);
    const moveToId = (args.moveToId as string | undefined) || null;
    const draft = new Draft(ctx);
    const category = await ownCategory(ctx, id);
    const refs = await categoryReferences(draft, ctx, id);
    if (Object.values(refs).some((count) => count > 0) && !moveToId) {
      throw new LocalRuleError('This category is in use: choose where to move what it has');
    }
    const index = await categoryIndex(ctx);
    const target = moveToId ? index.get(moveToId) : undefined;
    if (moveToId) {
      if (!target) throw new LocalNotFoundError('Target category not found');
      if (target.id === id || target.parentId === id) throw new LocalRuleError('Move it to a category other than itself or its subcategories');
      if (target.kind !== category.kind) throw new LocalRuleError('Move it to a category of the same kind (spending or income)');
    }
    if (target) {
      const to = target.id;
      const repoint = async (entity: string, field: string, where: Record<string, unknown>) => {
        for (const row of await draft.list(entity, { ...where, [field]: id })) draft.patch(entity, row.id, { [field]: to });
      };
      for (const child of await draft.list('Category', { userId: ctx.userId, parentId: id })) {
        draft.patch('Category', child.id, { parentId: target.parentId ?? to });
      }
      await repoint('Transaction', 'categoryId', { userId: ctx.userId });
      await repoint('Transaction', 'suggestedCategoryId', { userId: ctx.userId });
      await repoint('MerchantAlias', 'categoryId', { userId: ctx.userId });
      await repoint('RecurringExpense', 'categoryId', { userId: ctx.userId });
      await repoint('MerchantTaxId', 'categoryId', { userId: ctx.userId });
      await repoint('Debt', 'purposeCategoryId', { userId: ctx.userId });
      await repoint('DebtCharge', 'purposeCategoryId', {});
      await repoint('MerchantRule', 'categoryId', { userId: ctx.userId });
      // Budget caps add to the target's cap in the same budget.
      const budgets = new Set((await draft.list('Budget', { userId: ctx.userId })).map((b) => b.id));
      for (const cap of (await draft.list('BUDGET_CATEGORY', { categoryId: id })).filter((c) => budgets.has(String(c.budgetId)))) {
        const [existing] = await draft.list('BUDGET_CATEGORY', { budgetId: cap.budgetId, categoryId: to });
        if (existing) {
          draft.patch('BUDGET_CATEGORY', existing.id, undefined, { capAmount: num(cap.capAmount) });
          draft.delete('BUDGET_CATEGORY', cap.id);
        } else {
          draft.patch('BUDGET_CATEGORY', cap.id, { categoryId: to });
        }
      }
    }
    for (const t of await draft.list('CategoryTranslation', { categoryId: id })) draft.delete('CategoryTranslation', t.id);
    for (const h of await draft.list('CategoryHidden', { categoryId: id })) draft.delete('CategoryHidden', h.id);
    draft.delete('Category', id);
    await record(ctx, draft, {
      entity: 'Category',
      kind: 'delete',
      entityId: id,
      args: moveToId ? { moveToId } : null,
      label: opLabel('categoryDeleted', { name: category.name }),
      dependsOn: [id, moveToId],
      versioned: true,
    });
    return true;
  },

  async hideCategory(args, ctx) {
    const id = String(args.id);
    const category = (await categoryIndex(ctx)).get(id);
    if (!category) throw new LocalNotFoundError('Category not found');
    const draft = new Draft(ctx);
    for (const node of [category, ...category.children]) {
      const rowId = hiddenId(ctx, node.id);
      if (!(await draft.get('CategoryHidden', rowId))) draft.put('CategoryHidden', rowId, { id: rowId, userId: ctx.userId, categoryId: node.id });
    }
    await record(ctx, draft, { entity: 'Category', kind: 'hide', entityId: id, args: null, label: opLabel('categoryHidden', { name: category.name }), dependsOn: [id] });
    return true;
  },

  async showCategory(args, ctx) {
    const id = String(args.id);
    const category = (await categoryIndex(ctx)).get(id);
    if (!category) throw new LocalNotFoundError('Category not found');
    const draft = new Draft(ctx);
    const ids = [category.id, ...category.children.map((c) => c.id), ...(category.parentId ? [category.parentId] : [])];
    for (const categoryId of ids) {
      const rowId = hiddenId(ctx, categoryId);
      if (await draft.get('CategoryHidden', rowId)) draft.delete('CategoryHidden', rowId);
    }
    await record(ctx, draft, { entity: 'Category', kind: 'show', entityId: id, args: null, label: opLabel('categoryShown', { name: category.name }), dependsOn: [id] });
    return true;
  },

  async createContact(args, ctx) {
    const raw = String((args.input as Input | undefined)?.name ?? '');
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name) throw new LocalRuleError('The name cannot be empty');
    if (name.length > CONTACT_NAME_MAX) throw new LocalRuleError('The name is too long');
    const draft = new Draft(ctx);
    const existing = (await draft.list('Contact', { userId: ctx.userId })).find((c) => String(c.name).toLowerCase() === name.toLowerCase());
    if (existing) return { id: existing.id, name: existing.name, createdAt: existing.createdAt };
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    const row = { id, userId: ctx.userId, name, createdAt: now, updatedAt: now, version: 1 };
    draft.put('Contact', id, row);
    await record(ctx, draft, { entity: 'Contact', kind: 'create', entityId: id, args: { input: { name } }, label: opLabel('newContact', { name }), dependsOn: [] });
    return { id, name, createdAt: now };
  },

  async createMerchantAlias(args, ctx) {
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const valid = await validateAlias(draft, ctx, input);
    // A protected rule needs the privacy PIN, which only the server checks.
    if (valid.isProtected) throw new Error('OFFLINE_UNSUPPORTED');
    if ((await draft.list('MerchantAlias', { userId: ctx.userId })).length >= MAX_ALIASES_PER_USER) {
      throw new LocalRuleError(`You can have at most ${MAX_ALIASES_PER_USER} aliases`);
    }
    const id = ctx.uuid();
    const now = ctx.now.toISOString();
    draft.put('MerchantAlias', id, { id, userId: ctx.userId, ...valid, createdAt: now, updatedAt: now, version: 1 });
    await applyAliases(draft, ctx, draft);
    await record(ctx, draft, {
      entity: 'MerchantAlias',
      kind: 'create',
      entityId: id,
      args: { input },
      label: opLabel('newAlias', { name: valid.displayName }),
      dependsOn: [valid.categoryId, valid.transferAccountId],
    });
    const reader = readerOf(ctx);
    return (await mapAliases(reader, ctx, [(await reader.get('MerchantAlias', id))!]))[0];
  },

  async updateMerchantAlias(args, ctx) {
    const id = String(args.id);
    const input = args.input as Input;
    const draft = new Draft(ctx);
    const alias = await draft.get('MerchantAlias', id);
    if (!alias || alias.userId !== ctx.userId) throw new LocalNotFoundError('Alias not found');
    if (alias.isProtected) throw new LocalRuleError('Enter your privacy PIN', 'PRIVACY_LOCKED');
    const valid = await validateAlias(draft, ctx, input);
    if (valid.isProtected) throw new Error('OFFLINE_UNSUPPORTED');
    draft.patch('MerchantAlias', id, { ...valid, updatedAt: ctx.now.toISOString() });
    await applyAliases(draft, ctx, draft);
    await record(ctx, draft, {
      entity: 'MerchantAlias',
      kind: 'update',
      entityId: id,
      args: { input },
      label: opLabel('aliasEdited', { name: valid.displayName }),
      dependsOn: [id, valid.categoryId, valid.transferAccountId],
      versioned: true,
    });
    const reader = readerOf(ctx);
    return (await mapAliases(reader, ctx, [(await reader.get('MerchantAlias', id))!]))[0];
  },

  async deleteMerchantAlias(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const alias = await draft.get('MerchantAlias', id);
    if (!alias || alias.userId !== ctx.userId) throw new LocalNotFoundError('Alias not found');
    if (alias.isProtected) throw new LocalRuleError('Enter your privacy PIN', 'PRIVACY_LOCKED');
    draft.delete('MerchantAlias', id);
    // The movements it named: another rule may name them now.
    const named = (await userMovements(draft, ctx)).filter((t) => t.aliasId === id);
    for (const t of named) draft.patch('Transaction', t.id, { aliasId: null });
    await applyAliases(draft, ctx, draft, named.map((t) => ({ ...t, aliasId: null })));
    await record(ctx, draft, {
      entity: 'MerchantAlias',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('aliasDeleted', { name: String(alias.displayName) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },

  async deleteMerchantRule(args, ctx) {
    const id = String(args.id);
    const draft = new Draft(ctx);
    const rule = await draft.get('MerchantRule', id);
    if (!rule || rule.userId !== ctx.userId) throw new LocalNotFoundError('Rule not found');
    draft.delete('MerchantRule', id);
    await record(ctx, draft, {
      entity: 'MerchantRule',
      kind: 'delete',
      entityId: id,
      args: null,
      label: opLabel('ruleDeleted', { name: String(rule.pattern) }),
      dependsOn: [id],
      versioned: true,
    });
    return true;
  },
};
