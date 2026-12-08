import { useTranslations } from 'use-intl';
import { CalendarCheck, Pencil } from 'lucide-react-native';

import { checkFieldsOf, type ScreenshotRow } from '@finnit/core/screenshots/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { CHECK_CLASS } from './check-class';

/**
 * One movement read from the screenshot: include it or not, open it to fix
 * what was misread, and the payment it pays (a proposed one can be undone).
 */
export function LineRow({
  row,
  busy,
  onToggle,
  onEdit,
  onUndoPayment,
}: {
  row: ScreenshotRow;
  busy: boolean;
  onToggle: (include: boolean) => void;
  onEdit: () => void;
  onUndoPayment: () => void;
}) {
  const t = useTranslations('screenshots.review');
  const tn = useTranslations('newEntry');
  const name = row.merchant || t('noName');
  return (
    <TwView
      className={cn(
        'flex-row items-start gap-3 rounded-xl border border-outline p-3',
        row.included && row.needsCheck && CHECK_CLASS,
        !row.included && 'opacity-70',
      )}
    >
      <TwView className="pt-0.5">
        <Checkbox
          checked={row.included}
          disabled={busy}
          onCheckedChange={onToggle}
          label={t('include', { merchant: name })}
          hideLabel
        />
      </TwView>
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={t('edit', { merchant: name })}
        disabled={busy}
        onPress={onEdit}
        className="min-w-0 flex-1 gap-1"
      >
        <TwView className="flex-row items-start justify-between gap-2">
          <Text weight="medium" numberOfLines={1} className="flex-1 text-sm">
            {name}
          </Text>
          <Text weight="bold" className={cn('text-sm', row.direction === 'in' ? 'text-income' : 'text-on-background')}>
            {row.amount}
          </Text>
        </TwView>
        <TwView className="flex-row flex-wrap items-center gap-2">
          <Text className="text-xs text-on-surface-variant">{row.date}</Text>
          {row.inProcess ? <Badge variant="highlight" label={t('inProcess')} /> : null}
          {row.included && row.needsCheck ? (
            <Badge
              variant="outline"
              label={t('checkWhat', { fields: checkFieldsOf(row).map((f) => t(`fields.${f}`)).join(', ') })}
            />
          ) : null}
        </TwView>
        {row.payment ? (
          <TwView className="flex-row items-center gap-1.5">
            <Icon icon={CalendarCheck} size={12} color="--brand-ink" />
            <Text numberOfLines={1} className="flex-1 text-xs text-on-surface-variant">
              {row.payment.suggested
                ? tn('paymentSuggested', { payment: row.payment.label })
                : tn(row.payment.loan ? 'pays.bandLoan' : 'pays.band', { name: row.payment.label })}
            </Text>
            {row.payment.suggested ? (
              <TwPressable accessibilityRole="button" hitSlop={8} disabled={busy} onPress={onUndoPayment}>
                <Text weight="medium" className="text-xs text-brand-ink">
                  {tn('paymentSuggestedUndo')}
                </Text>
              </TwPressable>
            ) : null}
          </TwView>
        ) : null}
        {row.registered ? (
          <Text className="text-xs text-on-surface-variant">
            {t('registered', { name: row.registered.name || t('noName'), date: row.registered.date })}
          </Text>
        ) : null}
      </TwPressable>
      <TwView className="-mr-1 -mt-1">
        <Button variant="ghost" size="icon-xs" icon={Pencil} label={t('edit', { merchant: name })} disabled={busy} onPress={onEdit} />
      </TwView>
    </TwView>
  );
}
