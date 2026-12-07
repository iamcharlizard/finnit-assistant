import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { ScheduleRow } from '@finnit/core/debts/detail-view';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ScheduleItem } from '@/components/debts/schedule-item';

import type { RowAction } from './row-sheets';

export type ScheduleRowHandlers = {
  /** A card purchase's installments are neither paid nor moved here. */
  cardPurchase: boolean;
  /** A personal loan: a payment with money on it can be reopened (its money moves). */
  personal: boolean;
  onPay: (row: ScheduleRow) => void;
  onAction: (action: RowAction) => void;
  onParts: (row: ScheduleRow) => void;
};

/** The loan's payments, each with its "⋮" (pay, move, link, what it covers…). */
/** The scheduled payment (or installment) a personal loan's row reopens. */
export function reopenItemOf(row: ScheduleRow): string | null {
  return row.reopenItemId;
}

export function ScheduleRows({ rows, cardPurchase, personal, onPay, onAction, onParts }: { rows: ScheduleRow[] } & ScheduleRowHandlers) {
  const t = useTranslations('debts.detail');
  const router = useRouter();
  if (rows.length === 0) return <Text className="text-sm text-on-surface-variant">{t('scheduleEmpty')}</Text>;
  return rows.map((row, index) => (
    <ScheduleItem
      key={row.key}
      row={row}
      first={index === 0}
      statusLabel={t(`${cardPurchase ? 'cardStatus' : 'status'}.${row.status}`)}
      actions={{
        onPay: row.occurrenceId && !cardPurchase ? () => onPay(row) : undefined,
        onReschedule: row.occurrenceId && !cardPurchase ? () => onAction({ kind: 'reschedule', row }) : undefined,
        onEdit: row.editOccurrenceId ? () => onAction({ kind: 'edit', row }) : undefined,
        onLink: row.linkOccurrenceId ? () => onAction({ kind: 'link', row }) : undefined,
        onOpenMovement:
          row.unlinkOccurrenceId && row.transactionId
            ? () => router.push({ pathname: '/transaction/[id]', params: { id: row.transactionId! } })
            : undefined,
        onUnlink: row.unlinkOccurrenceId && row.transactionId ? () => onAction({ kind: 'unlink', row }) : undefined,
        onReopen: personal && reopenItemOf(row) ? () => onAction({ kind: 'reopen', row }) : undefined,
        onParts: row.parts.length > 0 ? () => onParts(row) : undefined,
      }}
    />
  ));
}
