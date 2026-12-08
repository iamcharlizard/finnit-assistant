import * as React from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useTranslations } from 'use-intl';
import { AlertTriangle, Info } from 'lucide-react-native';

import { maskLenderPreview, maskLenderReopenView } from '@finnit/core/debts/lender-payment';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentNote } from '@/components/debts/payment/payment-note';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { LenderItemList } from './lender-item-list';
import { ReceiverSelect } from './receiver-select';
import { useLenderReopen } from './use-lender-reopen';

/**
 * "Reabrir pago" of a personal loan's payment (the web's reopen dialog):
 * "Los $300.00 de este pago pasan a otro pago de Oscar", the lender's
 * other open payments to tick (none: the oldest first), and the one that
 * takes what is still left. A payment without money on it just reopens.
 * Saving reloads lists and the widget. Mounted while open.
 */
export function LenderReopenSheet({ itemId, onClose, onSaved }: { itemId: string; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('debts.lenderReopen');
  const { t: tt } = useLocalizer();
  const state = useLenderReopen({ itemId, onSaved });
  const { hidden } = useAmountsVisibility();
  const { saving } = state;
  // "Ocultar montos": nothing here is typed, so every amount is masked.
  const view = hidden && state.view ? maskLenderReopenView(state.view) : state.view;
  const preview = hidden && state.preview ? maskLenderPreview(state.preview) : state.preview;

  const scroll = React.useRef<ScrollViewInstance>(null);
  const receiverY = React.useRef(0);
  React.useEffect(() => {
    if (state.receiverMissing > 0) scroll.current?.scrollTo({ y: Math.max(0, receiverY.current - 24), animated: true });
  }, [state.receiverMissing]);

  const asksReceiver = Boolean(preview?.needsReceiver || (state.receiverId && state.picked.length > 0));
  const warning = Boolean(preview?.error);

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={t('title')}
      description={view?.note}
      closeLabel={tt('common.close')}
      footer={
        <Button
          label={saving ? t('saving') : view?.nothingToMove ? tt('recurring.actions.reopen') : t('submit')}
          onPress={() => void state.save()}
          disabled={saving || !view}
          className="w-full"
        />
      }
    >
      <SheetBody scrollRef={scroll}>
        {state.loadError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {state.loadError}
          </Text>
        ) : !view ? (
          <TwView className="gap-3">
            <Skeleton height={56} />
            <Skeleton height={56} />
          </TwView>
        ) : view.nothingToMove ? null : (
          <TwView className="gap-2">
            <Text weight="medium" className="text-sm">
              {t('itemsTitle')}
            </Text>
            <Text className="text-xs text-on-surface-variant">{t('itemsHint')}</Text>
            <LenderItemList view={view.receivers} picked={state.picked} results={preview?.results} onToggle={state.toggle} />
            {preview?.note ? (
              <PaymentNote icon={warning ? AlertTriangle : Info} warning={warning}>
                {preview.note}
              </PaymentNote>
            ) : null}
            {asksReceiver ? (
              <ReceiverSelect
                view={view.receivers}
                ids={state.receiverIds}
                value={state.receiverId}
                missing={state.receiverMissing > 0 && !state.receiverId}
                onChange={state.chooseReceiver}
                onY={(y) => (receiverY.current = y)}
              />
            ) : null}
          </TwView>
        )}
        {state.submitError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {state.submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
