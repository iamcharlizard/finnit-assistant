import { ScrollView } from 'react-native';

import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Text } from '../ui/text';
import { TONE_TEXT, type Tone } from './tone';

interface SimpleTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

interface SimpleTableRow {
  id: string;
  cells: Record<string, string>;
  tone?: Tone;
}

interface SimpleTableProps {
  columns: SimpleTableColumn[];
  rows: SimpleTableRow[];
  /** A last row in bold (sums). */
  totals?: Record<string, string>;
  /** Only the first rows (the chat's inline table; "Ver todo" shows the rest). */
  maxRows?: number;
  className?: string;
}

/** Narrowest a column gets before the table scrolls sideways. */
const FIRST_MIN = 132;
const COLUMN_MIN = 96;
const tabular = { fontVariant: ['tabular-nums' as const] };

function Cell({
  text,
  align,
  first,
  className,
  bold,
}: {
  text: string;
  align: 'left' | 'right';
  first: boolean;
  className?: string;
  bold?: boolean;
}) {
  return (
    <TwView style={{ flex: first ? 1.4 : 1, minWidth: first ? FIRST_MIN : COLUMN_MIN }} className="px-2 py-2">
      <Text
        weight={bold ? 'bold' : first ? 'medium' : 'regular'}
        numberOfLines={2}
        className={cn('text-xs', align === 'right' && 'text-right', className)}
        style={tabular}
      >
        {text}
      </Text>
    </TwView>
  );
}

/**
 * A small read-only table (the web's SimpleTable): a header, rows (their
 * tone colors the figures) and optional totals. Wider than the screen, it
 * scrolls sideways; each row reads as one line to screen readers.
 */
function SimpleTable({ columns, rows, totals, maxRows, className }: SimpleTableProps) {
  const shown = maxRows != null ? rows.slice(0, maxRows) : rows;
  const alignOf = (column: SimpleTableColumn) => column.align ?? 'left';
  return (
    <TwView className={cn('overflow-hidden rounded-input border border-outline', className)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ minWidth: '100%' }}>
        <TwView style={{ flexGrow: 1 }}>
          <TwView className="flex-row bg-track" importantForAccessibility="no-hide-descendants">
            {columns.map((column, i) => (
              <Cell key={column.key} text={column.label} align={alignOf(column)} first={i === 0} className="text-on-surface-variant" />
            ))}
          </TwView>
          {shown.map((row) => (
            <TwView
              key={row.id}
              accessible
              accessibilityLabel={columns.map((c) => `${c.label}: ${row.cells[c.key] ?? ''}`).join(', ')}
              className="flex-row border-t border-outline"
            >
              {columns.map((column, i) => (
                <Cell
                  key={column.key}
                  text={row.cells[column.key] ?? ''}
                  align={alignOf(column)}
                  first={i === 0}
                  className={i > 0 && row.tone ? TONE_TEXT[row.tone] : undefined}
                />
              ))}
            </TwView>
          ))}
          {totals ? (
            <TwView
              accessible
              accessibilityLabel={columns.map((c) => `${c.label}: ${totals[c.key] ?? ''}`).join(', ')}
              className="flex-row border-t border-outline bg-track"
            >
              {columns.map((column, i) => (
                <Cell key={column.key} text={totals[column.key] ?? ''} align={alignOf(column)} first={i === 0} bold />
              ))}
            </TwView>
          ) : null}
        </TwView>
      </ScrollView>
    </TwView>
  );
}

export { SimpleTable, type SimpleTableColumn, type SimpleTableProps, type SimpleTableRow };
