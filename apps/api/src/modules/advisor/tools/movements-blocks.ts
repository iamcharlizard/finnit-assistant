/** The tables `search_movements` shows: the groups, and the movements listed. */
import type {
  AdvisorBlock,
  AdvisorValue,
  TableColumn,
} from '@finnit/rules/advisor-blocks';
import { cents } from '@finnit/rules/advisor-math';
import {
  ADVISOR_COLUMN_KEYS,
  ADVISOR_NOTE_KEYS,
  ADVISOR_TITLE_KEYS,
  ADVISOR_VALUE_KEYS,
} from '../labels';
import { count, excludedNote, key, money, text, textValue } from './common';
import type { MovementFilters } from './movement-filters';
import type {
  FoundMovement,
  GroupBy,
  MovementGroup,
} from './movements-search.tool';
import type { ToolContext } from './tool.types';

/** Message key of a value the tool reports by id (types, statuses, sources…). */
const VALUE_OF: Record<string, string> = {
  private: ADVISOR_VALUE_KEYS.privateMovements,
  uncategorized: ADVISOR_VALUE_KEYS.unclassified,
  unnamed: ADVISOR_VALUE_KEYS.unnamed,
  income: ADVISOR_VALUE_KEYS.income,
  expense: ADVISOR_VALUE_KEYS.expense,
  transfer: ADVISOR_VALUE_KEYS.transfer,
  adjustment: ADVISOR_VALUE_KEYS.adjustment,
  confirmed: ADVISOR_VALUE_KEYS.confirmed,
  in_process: ADVISOR_VALUE_KEYS.inProcess,
  pending: ADVISOR_VALUE_KEYS.pending,
  cancelled: ADVISOR_VALUE_KEYS.cancelled,
  cash: ADVISOR_VALUE_KEYS.cash,
  debit: ADVISOR_VALUE_KEYS.debit,
  credit: ADVISOR_VALUE_KEYS.credit,
  savings: ADVISOR_VALUE_KEYS.savings,
  ewallet: ADVISOR_VALUE_KEYS.ewallet,
  manual: ADVISOR_VALUE_KEYS.manual,
  bank: ADVISOR_VALUE_KEYS.bank,
  receipt: ADVISOR_VALUE_KEYS.receipt,
  sms: ADVISOR_VALUE_KEYS.sms,
  statement: ADVISOR_VALUE_KEYS.statement,
};

const keyed = (id: string): AdvisorValue =>
  VALUE_OF[id] ? textValue(key(VALUE_OF[id])) : textValue(text(id));

/** The group column's heading for each grouping. */
const GROUP_COLUMN: Record<Exclude<GroupBy, 'none'>, string> = {
  category: ADVISOR_COLUMN_KEYS.category,
  parent_category: ADVISOR_COLUMN_KEYS.category,
  account: ADVISOR_COLUMN_KEYS.account,
  account_type: ADVISOR_COLUMN_KEYS.kind,
  month: ADVISOR_COLUMN_KEYS.month,
  type: ADVISOR_COLUMN_KEYS.type,
  status: ADVISOR_COLUMN_KEYS.status,
  source: ADVISOR_COLUMN_KEYS.source,
  name: ADVISOR_COLUMN_KEYS.name,
  search_term: ADVISOR_COLUMN_KEYS.name,
};

function groupCell(groupBy: GroupBy, g: MovementGroup): AdvisorValue {
  if (VALUE_OF[g.key]) return keyed(g.key);
  if (groupBy === 'month') return { kind: 'date', value: g.key };
  return textValue(text(g.name));
}

const total = (items: FoundMovement[], flow: 'in' | 'out') =>
  cents(items.filter((m) => m.flow === flow).reduce((s, m) => s + m.amount, 0));

export function movementBlocks(
  ctx: ToolContext,
  input: {
    currency: string;
    groupBy: GroupBy;
    groups: MovementGroup[];
    /** Every movement found, for the totals row. */
    all: FoundMovement[];
    /** The ones listed. */
    movements: FoundMovement[];
    filters: MovementFilters;
    otherCurrencies: string[];
  },
): AdvisorBlock[] {
  const { currency, groupBy, groups, all, movements, filters } = input;
  const note = filters.excludedCategories.length
    ? key(ADVISOR_NOTE_KEYS.excludedCategories, {
        categories: filters.excludedCategories.map((c) => c.name).join(', '),
      })
    : excludedNote(input.otherCurrencies);
  const blocks: AdvisorBlock[] = [];

  if (groupBy !== 'none' && groups.length > 0) {
    const hasIn = all.some((m) => m.flow === 'in');
    const hasOut = all.some((m) => m.flow === 'out');
    const columns: TableColumn[] = [
      { key: 'group', label: key(GROUP_COLUMN[groupBy]) },
      {
        key: 'count',
        label: key(ADVISOR_COLUMN_KEYS.count),
        align: 'right',
      },
      ...(hasIn
        ? [
            {
              key: 'in',
              label: key(ADVISOR_COLUMN_KEYS.moneyIn),
              align: 'right' as const,
            },
          ]
        : []),
      ...(hasOut
        ? [
            {
              key: 'out',
              label: key(ADVISOR_COLUMN_KEYS.moneyOut),
              align: 'right' as const,
            },
          ]
        : []),
    ];
    blocks.push({
      id: ctx.facts.blockId(),
      kind: 'table',
      title: key(ADVISOR_TITLE_KEYS.movementsSummary),
      ...(note ? { note } : {}),
      columns,
      rows: groups.map((g) => ({
        id: g.key,
        cells: {
          group: groupCell(groupBy, g),
          count: count(g.items.length),
          ...(hasIn
            ? { in: money(total(g.items, 'in'), currency, g.private) }
            : {}),
          ...(hasOut
            ? { out: money(total(g.items, 'out'), currency, g.private) }
            : {}),
        },
      })),
      totals: {
        count: count(all.length),
        ...(hasIn ? { in: money(total(all, 'in'), currency) } : {}),
        ...(hasOut ? { out: money(total(all, 'out'), currency) } : {}),
      },
    });
  }

  if (movements.length > 0) {
    blocks.push({
      id: ctx.facts.blockId(),
      kind: 'table',
      title: key(ADVISOR_TITLE_KEYS.movements),
      ...(note && blocks.length === 0 ? { note } : {}),
      columns: [
        { key: 'date', label: key(ADVISOR_COLUMN_KEYS.date) },
        { key: 'name', label: key(ADVISOR_COLUMN_KEYS.name) },
        { key: 'category', label: key(ADVISOR_COLUMN_KEYS.category) },
        { key: 'account', label: key(ADVISOR_COLUMN_KEYS.account) },
        {
          key: 'amount',
          label: key(ADVISOR_COLUMN_KEYS.amount),
          align: 'right',
        },
      ],
      rows: movements.map((m) => ({
        id: m.id,
        cells: {
          date: { kind: 'date', value: m.day },
          name: m.hidden
            ? keyed('private')
            : m.name
              ? textValue(text(m.name))
              : keyed('unnamed'),
          category: m.hidden
            ? keyed('private')
            : m.categoryId
              ? textValue(text(filters.categoryLabel(m.categoryId)))
              : keyed('uncategorized'),
          account: textValue(text(filters.accountLabel(m.accountId))),
          amount: money(m.amount, currency, m.hidden),
        },
        ...(m.flow === 'in' ? { tone: 'positive' as const } : {}),
      })),
    });
  }
  return blocks;
}
