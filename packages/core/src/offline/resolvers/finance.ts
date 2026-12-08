/**
 * Accounts, categories and movements answered on the device, the same way
 * the API answers them (its mappers, filters and keyset pages), from the
 * rows the device keeps.
 */
import type { LocalContext, RootResolver } from '../local-graphql';
import type { RowData } from '../types';

type Row = RowData & { id: string };

export const num = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const bool = (value: unknown): boolean => Boolean(value);
const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

/** The API's keyset cursors are the row id in base64. */
export const encodeCursor = (id: string) => btoa(id);
export const decodeCursor = (cursor: string) => {
  try {
    return atob(cursor);
  } catch {
    return '';
  }
};

/**
 * Where a list goes on after a cursor whose row is gone (deleted, or out
 * of the filter): the first item after it in the list's order, which
 * `sortKey` gives (the device's cursors carry it after a '|').
 */
type Resume<T> = { sortKey: (item: T) => string; descending: boolean };

const cursorParts = (cursor: string) => {
  const text = decodeCursor(cursor);
  const at = text.indexOf('|');
  return at === -1 ? { id: text, key: null } : { id: text.slice(0, at), key: text.slice(at + 1) };
};

/** A connection over an already ordered list (first/after or last/before). */
export function connection<T extends { id: string }>(
  items: T[],
  args: { first?: unknown; after?: unknown; last?: unknown; before?: unknown },
  max = 200,
  resume?: Resume<T>,
) {
  const cursorOf = (item: T) => (resume ? btoa(`${item.id}|${resume.sortKey(item)}`) : encodeCursor(item.id));
  const limit = Math.min(num(args.first ?? args.last ?? 20) || 20, max);
  const backward = !args.first && !args.after && Boolean(args.before);
  const cursorId = (args.after ?? args.before) as string | undefined;
  let start = 0;
  let end = items.length;
  if (cursorId) {
    const { id, key } = cursorParts(cursorId);
    let at = items.findIndex((item) => item.id === id);
    if (at === -1 && resume && key !== null) {
      // Its row is gone: go on from where it was in the order.
      const next = items.findIndex((item) => {
        const k = resume.sortKey(item);
        return resume.descending ? k < key : k > key;
      });
      at = (next === -1 ? items.length : next) - 1;
      if (backward) at += 1;
    }
    if (backward) end = at === -1 ? items.length : at;
    else start = at === -1 ? 0 : at + 1;
  }
  const window = backward ? items.slice(Math.max(start, end - limit), end) : items.slice(start, start + limit);
  const hasMore = backward ? end - limit > start : start + limit < end;
  return {
    totalCount: items.length,
    edges: window.map((node) => ({ node, cursor: cursorOf(node) })),
    pageInfo: {
      hasNextPage: backward ? false : hasMore,
      hasPreviousPage: backward ? hasMore : start > 0,
      startCursor: window[0] ? cursorOf(window[0]) : null,
      endCursor: window.at(-1) ? cursorOf(window.at(-1)!) : null,
    },
  };
}

// ── Categories ───────────────────────────────────────────────────────────

export interface CategoryNode {
  id: string;
  userId: string | null;
  parentId: string | null;
  name: string;
  originalName: string;
  key: string | null;
  kind: string;
  icon: string | null;
  color: string | null;
  sortOrder: number | null;
  excludeFromTotals: boolean;
  isDefault: boolean;
  editable: boolean;
  hidden: boolean;
  createdAt: string;
  parent: CategoryNode | null;
  children: CategoryNode[];
}

/** Every category the user sees (theirs and the catalog), named in their language. */
export async function categoryIndex(ctx: LocalContext): Promise<Map<string, CategoryNode>> {
  const rows = (await ctx.store.list('Category')) as Row[];
  const translations = (await ctx.store.list('CategoryTranslation', { where: { locale: ctx.locale } })) as Row[];
  const hidden = new Set(
    ((await ctx.store.list('CategoryHidden', { where: { userId: ctx.userId } })) as Row[]).map((h) => String(h.categoryId)),
  );
  const nameOf = new Map(translations.map((t) => [String(t.categoryId), String(t.name)]));
  const index = new Map<string, CategoryNode>();
  for (const row of rows) {
    if (row.userId !== null && row.userId !== undefined && row.userId !== ctx.userId) continue;
    index.set(row.id, {
      id: row.id,
      userId: str(row.userId),
      parentId: str(row.parentId),
      name: nameOf.get(row.id) ?? String(row.name),
      originalName: String(row.name),
      key: str(row.key),
      kind: String(row.kind ?? 'expense'),
      icon: str(row.icon),
      color: str(row.color),
      sortOrder: row.sortOrder === null || row.sortOrder === undefined ? null : num(row.sortOrder),
      excludeFromTotals: bool(row.excludeFromTotals),
      isDefault: bool(row.isDefault),
      editable: row.userId === ctx.userId && !row.isDefault,
      hidden: hidden.has(row.id),
      createdAt: String(row.createdAt),
      parent: null,
      children: [],
    });
  }
  for (const node of index.values()) {
    const parent = node.parentId ? index.get(node.parentId) : undefined;
    if (parent) {
      node.parent = parent;
      parent.children.push(node);
    }
  }
  return index;
}

const byCatalogOrder = (a: CategoryNode, b: CategoryNode) =>
  (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name);

/** The category and every subcategory below it. */
export function withDescendants(index: Map<string, CategoryNode>, id: string): string[] {
  const out = [id];
  const queue = [index.get(id)];
  while (queue.length) {
    const node = queue.shift();
    for (const child of node?.children ?? []) {
      out.push(child.id);
      queue.push(child);
    }
  }
  return out;
}

// ── Accounts ─────────────────────────────────────────────────────────────

export async function accountNodes(ctx: LocalContext): Promise<Map<string, Record<string, unknown>>> {
  const rows = (await ctx.store.list('Account', { where: { userId: ctx.userId } })) as Row[];
  const terms = new Map(((await ctx.store.list('CreditCardTerms')) as Row[]).map((t) => [String(t.accountId), t]));
  const out = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const t = terms.get(row.id);
    out.set(row.id, {
      id: row.id,
      userId: row.userId,
      type: row.type,
      name: row.name,
      currency: row.currency,
      balanceCurrent: num(row.balanceCurrent),
      archived: bool(row.archived),
      isDefaultCash: bool(row.isDefaultCash),
      includeInTotal: row.includeInTotal === undefined ? true : bool(row.includeInTotal),
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      creditCardTerms: t
        ? {
            accountId: row.id,
            statementDay: num(t.statementDay),
            paymentDueDay: num(t.paymentDueDay),
            interestRateAnnual: t.interestRateAnnual === null ? null : num(t.interestRateAnnual),
            gracePeriodDays: t.gracePeriodDays ?? null,
            minPaymentRule: t.minPaymentRule ?? null,
            updatedAt: t.updatedAt,
          }
        : null,
    });
  }
  return out;
}

// ── Movements ────────────────────────────────────────────────────────────

/** What the lists and the detail show of a movement (the API's presentTransaction). */
export function presentation(row: Row, alias: Row | undefined) {
  const ownName = str(row.aliasName)?.trim() || null;
  const isProtected = bool(alias?.isProtected);
  const isPrivate = bool(row.isPrivate) || bool(alias?.isPrivate) || isProtected;
  const original = str(row.merchantName)?.trim() || str(row.description)?.trim() || null;
  const displayName = ownName ?? (alias ? String(alias.displayName) : null) ?? (isPrivate ? 'Movimiento privado' : (original ?? ''));
  return {
    displayName,
    isPrivate,
    ownPrivate: bool(row.isPrivate),
    // Never revealed offline (the device doesn't keep a private movement's text).
    originalLocked: isProtected,
    aliasRule: alias
      ? {
          id: alias.id,
          displayName: String(alias.displayName),
          isPrivate: bool(alias.isPrivate) || isProtected,
          isProtected,
          pattern: isPrivate ? null : str(alias.pattern),
        }
      : null,
    hasOwnAlias: ownName !== null,
    originalDescription: isPrivate ? null : original,
    merchantName: isPrivate ? null : str(row.merchantName),
    description: isPrivate ? null : str(row.description),
    notes: isPrivate ? null : str(row.notes),
  };
}

export interface MovementCaches {
  accounts: Map<string, Record<string, unknown>>;
  categories: Map<string, CategoryNode>;
  aliases: Map<string, Row>;
  transfers: Map<string, { transferId: string; direction: 'out' | 'in'; otherId: string; converted: boolean }>;
  /** The accounts' open "Diferencia con el banco" movements. */
  bankDifferences?: Set<string>;
  /** Paso a meses: the bank's credits linked as a plan's reversal, by id. */
  reversals?: Map<string, PlanRef>;
  /** The purchases whose plan has its reversal linked (out of the totals). */
  movedPurchases?: Map<string, PlanRef>;
  /** Every card plan's whole purchase, by the purchase's id. */
  purchases?: Map<string, PlanRef>;
  /** What each movement pays (the API's `paymentLink`), by id. */
  paymentLinks?: Map<string, PaymentLinkKind>;
}

/** What a movement pays: the API's TransactionPaymentLink. */
type PaymentLinkKind = 'recurring' | 'loan' | 'installments';

/** A purchase in installments, by name (the API's InstallmentsPlanRef). */
export interface PlanRef {
  debtId: string;
  debtName: string;
}

/**
 * Paso a meses: each card plan with its reversal linked, by the reversal's
 * id and by its purchase's id.
 */
export async function installmentsReversals(ctx: LocalContext) {
  const reversals = new Map<string, PlanRef>();
  const movedPurchases = new Map<string, PlanRef>();
  const purchases = new Map<string, PlanRef>();
  const debts = (await ctx.store.list('Debt', { where: { userId: ctx.userId, loanType: 'card_installments' } })) as Row[];
  for (const debt of debts) {
    const ref = { debtId: debt.id, debtName: String(debt.name) };
    if (debt.purchaseTransactionId) purchases.set(String(debt.purchaseTransactionId), ref);
    if (!debt.reversalTransactionId) continue;
    reversals.set(String(debt.reversalTransactionId), ref);
    if (debt.purchaseTransactionId) movedPurchases.set(String(debt.purchaseTransactionId), ref);
  }
  return { reversals, movedPurchases, purchases };
}

/**
 * What each movement pays, like the API's PaymentLinkLoader: a card plan's
 * purchase or installment wins over a loan's payment, and that over a
 * recurring expense's payment.
 */
export async function paymentLinks(ctx: LocalContext, purchases: ReadonlyMap<string, PlanRef>): Promise<Map<string, PaymentLinkKind>> {
  const loanTypes = new Map<string, string | null>();
  for (const d of (await ctx.store.list('Debt', { where: { userId: ctx.userId } })) as Row[]) loanTypes.set(d.id, str(d.loanType));
  const expenseDebt = new Map<string, string | null>();
  for (const e of (await ctx.store.list('RecurringExpense', { where: { userId: ctx.userId } })) as Row[]) expenseDebt.set(e.id, str(e.debtId));
  const rank: Record<PaymentLinkKind, number> = { recurring: 1, loan: 2, installments: 3 };
  const links = new Map<string, PaymentLinkKind>();
  const put = (id: unknown, kind: PaymentLinkKind) => {
    if (!id) return;
    const key = String(id);
    const had = links.get(key);
    if (!had || rank[kind] > rank[had]) links.set(key, kind);
  };
  const ofDebt = (debtId: string): PaymentLinkKind => (loanTypes.get(debtId) === 'card_installments' ? 'installments' : 'loan');
  for (const o of (await ctx.store.list('RecurringOccurrence')) as Row[]) {
    if (!o.transactionId || !expenseDebt.has(String(o.recurringExpenseId))) continue;
    const debtId = expenseDebt.get(String(o.recurringExpenseId));
    put(o.transactionId, debtId ? ofDebt(debtId) : 'recurring');
  }
  for (const p of (await ctx.store.list('DebtPayment')) as Row[]) {
    if (p.transactionId && loanTypes.has(String(p.debtId))) put(p.transactionId, ofDebt(String(p.debtId)));
  }
  for (const id of purchases.keys()) put(id, 'installments');
  return links;
}

/** The purchases that moved to installments: their installments count, not them. */
export async function movedPurchaseIds(ctx: LocalContext): Promise<ReadonlySet<string>> {
  return new Set((await installmentsReversals(ctx)).movedPurchases.keys());
}

export async function movementCaches(ctx: LocalContext): Promise<MovementCaches> {
  const transfers = new Map<string, { transferId: string; direction: 'out' | 'in'; otherId: string; converted: boolean }>();
  for (const t of (await ctx.store.list('Transfer')) as Row[]) {
    const converted = Boolean(t.convertedAt);
    transfers.set(String(t.fromTxnId), { transferId: t.id, direction: 'out', otherId: String(t.toTxnId), converted });
    transfers.set(String(t.toTxnId), { transferId: t.id, direction: 'in', otherId: String(t.fromTxnId), converted });
  }
  const bankDifferences = new Set<string>();
  for (const a of (await ctx.store.list('Account', { where: { userId: ctx.userId } })) as Row[]) {
    if (a.bankDifferenceTransactionId) bankDifferences.add(String(a.bankDifferenceTransactionId));
  }
  const { reversals, movedPurchases, purchases } = await installmentsReversals(ctx);
  return {
    bankDifferences,
    reversals,
    movedPurchases,
    purchases,
    paymentLinks: await paymentLinks(ctx, purchases),
    accounts: await accountNodes(ctx),
    categories: await categoryIndex(ctx),
    aliases: new Map(((await ctx.store.list('MerchantAlias', { where: { userId: ctx.userId } })) as Row[]).map((a) => [a.id, a])),
    transfers,
  };
}

export function mapMovement(row: Row, caches: MovementCaches, rowsById?: Map<string, Row>) {
  const alias = row.aliasId ? caches.aliases.get(String(row.aliasId)) : undefined;
  const shown = presentation(row, alias);
  const transfer = caches.transfers.get(row.id);
  const other = transfer ? rowsById?.get(transfer.otherId) : undefined;
  const otherAccount = other ? caches.accounts.get(String(other.accountId)) : undefined;
  return {
    id: row.id,
    userId: row.userId,
    accountId: row.accountId,
    categoryId: str(row.categoryId),
    type: row.type,
    amount: num(row.amount),
    balanceEffect: row.balanceEffect === null || row.balanceEffect === undefined ? null : num(row.balanceEffect),
    currency: row.currency,
    txnDate: row.txnDate,
    isPending: bool(row.isPending),
    inProcess: bool(row.inProcess),
    cancelledAt: row.cancelledAt ?? null,
    isRecurringInstance: bool(row.isRecurringInstance),
    source: row.source ?? 'manual',
    externalId: row.externalId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: num(row.version) || 1,
    aliasId: str(row.aliasId),
    categorySource: row.categorySource ?? null,
    bankDifference: caches.bankDifferences?.has(row.id) ?? false,
    installmentsReversalOf: caches.reversals?.get(row.id) ?? null,
    movedToInstallmentsOf: caches.movedPurchases?.get(row.id) ?? null,
    installmentsPurchaseOf: caches.purchases?.get(row.id) ?? null,
    paymentLink: row.type === 'transfer' ? null : (caches.paymentLinks?.get(row.id) ?? null),
    ...shown,
    account: caches.accounts.get(String(row.accountId)) ?? null,
    category: row.categoryId ? (caches.categories.get(String(row.categoryId)) ?? null) : null,
    suggestedCategory: row.suggestedCategoryId ? (caches.categories.get(String(row.suggestedCategoryId)) ?? null) : null,
    transferDirection: transfer?.direction ?? null,
    transferId: transfer?.transferId ?? null,
    transferCounterpart:
      transfer && other
        ? {
            transferId: transfer.transferId,
            converted: transfer.converted,
            transactionId: transfer.otherId,
            accountId: String(other.accountId),
            accountName: String(otherAccount?.name ?? ''),
            direction: transfer.direction,
            keptOnDelete: transfer.converted,
          }
        : null,
    attachments: [],
    recurringPayment: null,
    loanPayment: null,
  };
}

/** The scheduled payment a movement paid (the API's `recurringPayment`, a loan's too). */
async function movementRecurringPayment(ctx: LocalContext, transactionId: string) {
  const [occurrence] = (await ctx.store.list('RecurringOccurrence', { where: { transactionId } })) as Row[];
  if (!occurrence) return null;
  const expense = (await ctx.store.get('RecurringExpense', String(occurrence.recurringExpenseId))) as Row | null;
  if (!expense || expense.userId !== ctx.userId) return null;
  return {
    occurrenceId: occurrence.id,
    recurringExpenseId: expense.id,
    name: String(expense.name),
    dueDate: occurrence.dueDate,
  };
}

/**
 * The loans a movement pays (the API's `loanPayments`, and the first as
 * `loanPayment`): each with what it put on each installment or scheduled
 * payment, in date order (undated last).
 */
async function movementLoanPayments(ctx: LocalContext, transactionId: string) {
  const payments = ((await ctx.store.list('DebtPayment', { where: { transactionId } })) as Row[]).sort(
    (a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id),
  );
  const loanPayments = [];
  for (const payment of payments) {
    const debt = (await ctx.store.get('Debt', String(payment.debtId))) as Row | null;
    if (!debt || debt.userId !== ctx.userId) continue;
    const contact = debt.lenderContactId ? ((await ctx.store.get('Contact', String(debt.lenderContactId))) as Row | null) : null;
    const [expense] = (await ctx.store.list('RecurringExpense', { where: { debtId: debt.id } })) as Row[];
    const occurrence = expense
      ? ((await ctx.store.list('RecurringOccurrence', { where: { recurringExpenseId: expense.id, transactionId } })) as Row[])[0]
      : undefined;
    const items = [];
    for (const a of (await ctx.store.list('DebtPaymentAllocation', { where: { paymentId: payment.id } })) as Row[]) {
      if (a.installmentId) {
        const row = (await ctx.store.get('DebtChargeInstallment', String(a.installmentId))) as Row | null;
        const charge = row ? ((await ctx.store.get('DebtCharge', String(row.chargeId))) as Row | null) : null;
        if (!row || !charge) continue;
        const count = ((await ctx.store.list('DebtChargeInstallment', { where: { chargeId: charge.id } })) as Row[]).length;
        items.push({
          id: row.id,
          kind: 'installment',
          description: str(charge.description),
          number: num(row.number),
          of: Math.max(num(charge.installments ?? 1) || 1, count),
          dueDate: row.dueDate ?? null,
          amount: num(a.amount),
        });
      } else if (a.occurrenceId) {
        const o = (await ctx.store.get('RecurringOccurrence', String(a.occurrenceId))) as Row | null;
        if (!o) continue;
        items.push({ id: o.id, kind: 'occurrence', description: String(debt.name), number: 0, of: 0, dueDate: o.dueDate, amount: num(a.amount) });
      }
    }
    if (items.length === 0 && occurrence) {
      items.push({
        id: occurrence.id,
        kind: 'occurrence',
        description: String(debt.name),
        number: 0,
        of: 0,
        dueDate: occurrence.dueDate,
        amount: num(payment.amount),
      });
    }
    const time = (d: unknown) => (d ? Date.parse(String(d)) : Number.POSITIVE_INFINITY);
    items.sort((a, b) => time(a.dueDate) - time(b.dueDate));
    loanPayments.push({
      debtId: debt.id,
      debtName: String(debt.name),
      lenderName: str(contact?.name ?? debt.lenderName),
      amount: num(payment.amount),
      items,
      occurrenceId: occurrence?.id ?? null,
      dueDate: occurrence?.dueDate ?? null,
    });
  }
  return { loanPayments, loanPayment: loanPayments[0] ?? null };
}

type Filters = Record<string, unknown>;

/** The API's TransactionFilters, applied to the device's rows. */
export function filterMovements(
  rows: Row[],
  filters: Filters | null | undefined,
  caches: MovementCaches,
  pendingTransferSuggestion: Set<string>,
): Row[] {
  if (!filters) return rows;
  const f = filters;
  const time = (value: unknown) => Date.parse(String(value));
  let categoryIds: Set<string> | null = null;
  if (f.categoryIds || f.includeUncategorized) {
    categoryIds = new Set((f.categoryIds as string[] | undefined ?? []).flatMap((id) => withDescendants(caches.categories, id)));
  }
  const oneCategory = f.categoryId ? new Set(withDescendants(caches.categories, String(f.categoryId))) : null;
  const search = typeof f.search === 'string' ? f.search.trim().toLowerCase() : '';
  return rows.filter((row) => {
    if (f.accountId && row.accountId !== f.accountId) return false;
    if (Array.isArray(f.accountIds) && !f.accountIds.includes(row.accountId)) return false;
    if (Array.isArray(f.types) && !f.types.includes(row.type)) return false;
    if (categoryIds) {
      const inCategories = (row.categoryId && categoryIds.has(String(row.categoryId))) || (f.includeUncategorized && !row.categoryId);
      if (f.categoriesForExpensesOnly ? row.type === 'expense' && !inCategories : !inCategories) return false;
    }
    if (f.uncategorized !== undefined && f.uncategorized !== null) {
      if (f.uncategorized ? row.categoryId : !row.categoryId) return false;
    } else if (oneCategory && !oneCategory.has(String(row.categoryId))) return false;
    if (f.type && row.type !== f.type) return false;
    if (f.source && row.source !== f.source) return false;
    if (f.isPending !== undefined && f.isPending !== null && bool(row.isPending) !== f.isPending) return false;
    if (Array.isArray(f.statuses)) {
      const status = row.cancelledAt ? 'cancelled' : row.isPending ? 'pending' : 'completed';
      if (!f.statuses.includes(status)) return false;
    }
    if (f.aliasId && (row.aliasId !== f.aliasId || row.aliasName)) return false;
    if (f.startDate && time(row.txnDate) < time(f.startDate)) return false;
    if (f.endDate && time(row.txnDate) > time(f.endDate)) return false;
    if (f.categorizable && (!['expense', 'income'].includes(String(row.type)) || pendingTransferSuggestion.has(row.id))) return false;
    if (f.hasSuggestion !== undefined && f.hasSuggestion !== null && Boolean(row.suggestedCategoryId) !== f.hasSuggestion) return false;
    if (search) {
      const alias = row.aliasId ? caches.aliases.get(String(row.aliasId)) : undefined;
      const shown = presentation(row, alias);
      const texts = [str(row.aliasName), !row.aliasName ? str(alias?.displayName) : null];
      if (!shown.isPrivate) texts.push(str(row.description), str(row.merchantName));
      if (!texts.some((t) => t?.toLowerCase().includes(search))) return false;
    }
    return true;
  });
}

/** Newest first, the id breaking ties (the API's order). */
export const newestFirst = (a: Row, b: Row) =>
  String(b.txnDate).localeCompare(String(a.txnDate)) || b.id.localeCompare(a.id);

async function movementRows(ctx: LocalContext): Promise<Row[]> {
  return (await ctx.store.list('Transaction', { where: { userId: ctx.userId } })) as Row[];
}

async function pendingSuggestions(ctx: LocalContext): Promise<Set<string>> {
  const rows = (await ctx.store.list('TransferSuggestion', { where: { userId: ctx.userId, status: 'pending' } })) as Row[];
  return new Set(rows.map((r) => String(r.transactionId)));
}

/**
 * Counted in totals: confirmed, not cancelled, in a category that counts,
 * and not a purchase that moved to installments (`movedPurchases`: its
 * installments count instead).
 */
export function countsInTotals(
  row: Row,
  categories: Map<string, CategoryNode>,
  movedPurchases?: { has(id: string): boolean },
): boolean {
  if (row.isPending || row.cancelledAt) return false;
  if (movedPurchases?.has(row.id)) return false;
  const category = row.categoryId ? categories.get(String(row.categoryId)) : undefined;
  return !(category?.excludeFromTotals || category?.parent?.excludeFromTotals);
}

export const financeQueries: Record<string, RootResolver> = {
  async accounts(args, ctx) {
    let list = [...(await accountNodes(ctx)).values()];
    if (args.archived !== undefined && args.archived !== null) list = list.filter((a) => a.archived === args.archived);
    if (args.type) list = list.filter((a) => a.type === args.type);
    list.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    return connection(list as { id: string }[], args, 100);
  },

  async categories(args, ctx) {
    const index = await categoryIndex(ctx);
    return [...index.values()].filter((c) => args.includeHidden || !c.hidden).sort(byCatalogOrder);
  },

  async transactions(args, ctx) {
    const caches = await movementCaches(ctx);
    const all = (await movementRows(ctx)).sort(newestFirst);
    const rowsById = new Map(all.map((r) => [r.id, r]));
    const filtered = filterMovements(all, args.filters as Filters, caches, await pendingSuggestions(ctx));
    // Newest first: the day, then the id (the order of newestFirst).
    const page = connection(filtered, args, 200, { sortKey: (r) => `${String(r.txnDate)}|${r.id}`, descending: true });
    return {
      ...page,
      edges: page.edges.map((edge) => ({ ...edge, node: mapMovement(edge.node as Row, caches, rowsById) })),
    };
  },

  async transaction(args, ctx) {
    const row = (await ctx.store.get('Transaction', String(args.id))) as Row | null;
    if (!row || row.userId !== ctx.userId) throw new Error('Transaction not found');
    const caches = await movementCaches(ctx);
    const transfer = caches.transfers.get(row.id);
    const rowsById = new Map<string, Row>([[row.id, row]]);
    if (transfer) {
      const other = (await ctx.store.get('Transaction', transfer.otherId)) as Row | null;
      if (other) rowsById.set(other.id, other);
    }
    return {
      ...mapMovement(row, caches, rowsById),
      recurringPayment: await movementRecurringPayment(ctx, row.id),
      ...(await movementLoanPayments(ctx, row.id)),
    };
  },


  async transactionSpending(args, ctx) {
    const caches = await movementCaches(ctx);
    const filters = (args.filters as Filters | undefined) ?? {};
    if ((filters.type && filters.type !== 'expense') || (Array.isArray(filters.types) && !filters.types.includes('expense'))) {
      return { totalExpenses: 0, categoryBreakdown: [] };
    }
    // A possible transfer waiting for the user's answer isn't spending yet.
    const suggested = await pendingSuggestions(ctx);
    const rows = filterMovements(await movementRows(ctx), filters, caches, suggested).filter(
      (r) => r.type === 'expense' && !r.isPending && !r.cancelledAt && !suggested.has(r.id) && countsInTotals(r, caches.categories, caches.movedPurchases),
    );
    return spendingByCategory(rows, caches.categories);
  },
};

/** Spending grouped in the main category (the API's breakdown). */
/** The API's spending: confirmed expenses by their own category (none: total only), with each one's share. */
export function spendingByCategory(rows: Row[], categories: Map<string, CategoryNode>) {
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const row of rows) {
    total += num(row.amount);
    if (!row.categoryId) continue;
    const id = String(row.categoryId);
    byCategory.set(id, (byCategory.get(id) ?? 0) + num(row.amount));
  }
  return {
    totalExpenses: total,
    categoryBreakdown: [...byCategory].map(([categoryId, amount]) => ({
      categoryId,
      categoryName: categories.get(categoryId)?.name ?? 'Unknown',
      amount,
      percentage: total > 0 ? Math.round((amount / total) * 10000) / 100 : 0,
    })),
  };
}
