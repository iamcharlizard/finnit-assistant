import { useTranslations } from 'use-intl';
import { ChevronRight } from 'lucide-react-native';

import type { ScheduleRow, ScheduleRowPart } from '@finnit/core/debts/detail-view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * What one payment of the loan covers: each purchase's installment with its
 * amount. An open one opens to change its date or amount, like from the
 * purchase's own payments.
 */
export function PaymentPartsSheet({
  row,
  canEdit,
  onEdit,
  onClose,
}: {
  row: ScheduleRow;
  /** Whether this part can change (stored and still open). */
  canEdit: (part: ScheduleRowPart) => boolean;
  onEdit: (part: ScheduleRowPart) => void;
  onClose: () => void;
}) {
  const tc = useTranslations('debts.chargeSchedule');
  const { t } = useLocalizer();
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={tc('concepts.title', { date: row.dateLabel })}
      description={tc('concepts.description')}
      closeLabel={t('common.close')}
    >
      <SheetBody contentClassName="gap-0">
        {row.parts.map((part, index) => {
          const editable = canEdit(part);
          const content = (
            <>
              <Text className="min-w-0 flex-1 text-sm">{part.label}</Text>
              <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
                {part.amountLabel}
              </Text>
              {editable ? <Icon icon={ChevronRight} size={18} color="--on-surface-variant" /> : <TwView className="w-[18px]" />}
            </>
          );
          const rowClass = cn('flex-row items-center gap-3 py-2.5', index > 0 && 'border-t border-glass-border');
          return editable ? (
            <TwPressable
              key={`${part.chargeId}-${part.number}`}
              accessibilityRole="button"
              accessibilityLabel={`${tc('edit.action')}: ${part.label}`}
              onPress={() => onEdit(part)}
              className={cn(rowClass, 'active:opacity-70')}
            >
              {content}
            </TwPressable>
          ) : (
            <TwView key={`${part.chargeId}-${part.number}`} className={rowClass}>
              {content}
            </TwView>
          );
        })}
        <TwView className="flex-row justify-between border-t border-outline pt-2.5">
          <Text weight="medium" className="text-sm">
            {t('debts.detail.columns.payment')}
          </Text>
          <Text weight="bold" className="text-sm" style={{ fontVariant: ['tabular-nums'] }}>
            {row.amountLabel}
          </Text>
        </TwView>
      </SheetBody>
    </Sheet>
  );
}
