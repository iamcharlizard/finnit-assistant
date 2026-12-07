import * as React from 'react';
import { useTranslations } from 'use-intl';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';

import type { LenderPaymentPreview, LenderPaymentView } from '@finnit/core/debts/lender-payment';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentNote } from '@/components/debts/payment/payment-note';
import { LenderItemList } from './lender-item-list';
import { ReceiverSelect } from './receiver-select';

/**
 * What the payment covers: every open item owed to the lender, grouped by
 * loan, what the ticked ones get ("Cubre $X"), the note (abono, shortfall,
 * money left) and, when money is left, the payment that receives it
 * (marked when the user saved without one; `onReceiverY` gives where it is
 * in the scrolling body).
 */
export function LenderItems({
  view,
  preview,
  picked,
  receiverId,
  receiverMissing,
  onToggle,
  onReceiver,
  onReceiverY,
}: {
  view: LenderPaymentView;
  preview: LenderPaymentPreview | null;
  picked: string[];
  receiverId: string | null;
  receiverMissing: boolean;
  onToggle: (id: string, on: boolean) => void;
  onReceiver: (id: string) => void;
  onReceiverY?: (y: number) => void;
}) {
  const t = useTranslations('debts.lenderPayment');
  const top = React.useRef(0);
  const asksReceiver = Boolean(preview && (preview.needsReceiver || (receiverId && preview.surplus > 0)));
  const warning = Boolean(preview && (preview.needsReceiver || preview.error === 'overBalance' || preview.shortfall > 0));

  return (
    <TwView className="gap-2" onLayout={(event) => (top.current = event.nativeEvent.layout.y)}>
      <Text weight="medium" className="text-sm">
        {t('itemsTitle')}
      </Text>
      <Text className="text-xs text-on-surface-variant">{t('itemsHint')}</Text>
      <LenderItemList view={view} picked={picked} results={preview?.results} onToggle={onToggle} />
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
      {asksReceiver && preview ? (
        <ReceiverSelect
          view={view}
          ids={preview.receiverIds}
          value={receiverId}
          missing={receiverMissing && !receiverId}
          onChange={onReceiver}
          onY={(y) => onReceiverY?.(top.current + y)}
        />
      ) : null}
    </TwView>
  );
}
