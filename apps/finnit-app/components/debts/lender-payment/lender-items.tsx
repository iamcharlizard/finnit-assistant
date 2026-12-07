import { useTranslations } from 'use-intl';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';

import type { LenderPaymentPreview, LenderPaymentView } from '@finnit/core/debts/lender-payment';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentNote } from '@/components/debts/payment/payment-note';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { LenderItemRow } from './lender-item-row';

/**
 * What the payment covers: every open item owed to the lender, grouped by
 * loan, what the ticked ones get ("Cubre $X"), the note (abono, shortfall,
 * money left) and, when money is left, the payment that receives it.
 */
export function LenderItems({
  view,
  preview,
  picked,
  receiverId,
  onToggle,
  onReceiver,
}: {
  view: LenderPaymentView;
  preview: LenderPaymentPreview | null;
  picked: string[];
  receiverId: string | null;
  onToggle: (id: string, on: boolean) => void;
  onReceiver: (id: string) => void;
}) {
  const t = useTranslations('debts.lenderPayment');
  const { t: tt } = useLocalizer();
  const byId = new Map(view.items.map((item) => [item.id, item]));
  const receivers = (preview?.receiverIds ?? []).flatMap((id) => {
    const item = byId.get(id);
    return item ? [{ value: id, label: item.concept, hint: `${item.dateLabel} · ${item.dueLabel}` }] : [];
  });
  const asksReceiver = Boolean(preview && (preview.needsReceiver || (receiverId && preview.surplus > 0)));
  const warning = Boolean(preview && (preview.needsReceiver || preview.error === 'overBalance' || preview.shortfall > 0));

  return (
    <TwView className="gap-2">
      <Text weight="medium" className="text-sm">
        {t('itemsTitle')}
      </Text>
      <Text className="text-xs text-on-surface-variant">{t('itemsHint')}</Text>
      {view.loans
        .filter((loan) => loan.items.length > 0)
        .map((loan) => (
          <TwView key={loan.debtId} className="gap-1">
            {view.loans.length > 1 ? (
              <TwView className="flex-row items-center justify-between gap-2 px-1">
                <Text weight="bold" numberOfLines={1} className="min-w-0 flex-1 text-xs uppercase tracking-wide text-on-surface-variant">
                  {loan.name}
                </Text>
                <Text className="text-xs text-on-surface-variant" style={{ fontVariant: ['tabular-nums'] }}>
                  {loan.balanceLabel}
                </Text>
              </TwView>
            ) : null}
            <TwView className="rounded-input border border-input">
              {loan.items.map((item, index) => (
                <LenderItemRow
                  key={item.id}
                  item={item}
                  first={index === 0}
                  checked={picked.includes(item.id)}
                  result={preview?.results[item.id]}
                  onToggle={(on) => onToggle(item.id, on)}
                />
              ))}
            </TwView>
          </TwView>
        ))}
      {preview && preview.mode === 'items' && preview.covers > 0 ? (
        <Text weight="medium" className="px-1 text-sm" style={{ fontVariant: ['tabular-nums'] }}>
          {preview.coversLabel}
        </Text>
      ) : null}
      {preview?.note ? (
        <PaymentNote icon={warning ? AlertTriangle : preview.mode === 'abono' ? Info : CheckCircle2} warning={warning}>
          {preview.note}
        </PaymentNote>
      ) : null}
      {asksReceiver ? (
        <Select
          label={t('receiver')}
          title={t('receiver')}
          options={receivers}
          value={receiverId && receivers.some((r) => r.value === receiverId) ? receiverId : null}
          onValueChange={onReceiver}
          placeholder={t('receiverPlaceholder')}
          closeLabel={tt('common.close')}
        />
      ) : null}
    </TwView>
  );
}
