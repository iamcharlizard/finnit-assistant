import * as React from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useTranslations } from 'use-intl';

import { maskLenderPaymentView, maskLenderPreview, type LenderDialogPrefill, type LenderTarget } from '@finnit/core/debts/lender-payment';
import { maskMoneyText } from '@finnit/core/finance/mask';
import type { DayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentFields } from '@/components/debts/payment/payment-fields';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useAmountsVisibility } from '@/lib/privacy/amounts-visibility';
import { LenderItems } from './lender-items';
import { useLenderPayment, type LenderPaymentOrigin } from './use-lender-payment';

const EXPENSE = { kind: 'expense' } as const;

/**
 * The web's lender PaymentDialog: "Pagar a Oscar · Te falta $X", one
 * payment for everything owed on the lender's personal loans. The user
 * ticks what it covers (none = an abono, oldest first), picks where the
 * money left over goes, and gives amount, date, account and category.
 * Opened from a loan (`target` its contact, or the loan when the lender
 * is only a name) or from one of its scheduled payments (`from`: its items
 * come ticked); with `prefill`, filled with an expense the new-entry form
 * didn't save; with `movementId`, an expense already recorded is the
 * payment ("Ligar gasto": its amount, account and date are fixed). Saving
 * reloads lists and the widget. Mounted while open.
 */
export function LenderPaymentSheet({
  target,
  from,
  prefill,
  movementId,
  today,
  onClose,
  onSaved,
}: {
  target: LenderTarget;
  from?: LenderPaymentOrigin;
  prefill?: LenderDialogPrefill;
  movementId?: string;
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('debts.lenderPayment');
  const { t: tt } = useLocalizer();
  const state = useLenderPayment({ target, from, prefill, movementId, today, onSaved });
  const { hidden } = useAmountsVisibility();
  const { saving, existing } = state;
  // "Ocultar montos": what is owed is masked; what the user types (and its
  // preview) stays, except an expense already recorded's.
  const view = hidden && state.view ? maskLenderPaymentView(state.view) : state.view;
  const preview = hidden && existing && state.preview ? maskLenderPreview(state.preview) : state.preview;
  const empty = view !== null && view.items.length === 0 && view.extras.length === 0;
  const loading = !view || (Boolean(movementId) && !existing);

  // Saved with money left and no receiver: bring the picker into view.
  const scroll = React.useRef<ScrollViewInstance>(null);
  const receiverY = React.useRef(0);
  React.useEffect(() => {
    if (state.receiverMissing > 0) scroll.current?.scrollTo({ y: Math.max(0, receiverY.current - 24), animated: true });
  }, [state.receiverMissing]);

  const submitLabel = existing ? t('linkSubmit') : t('submit');
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={view?.title ?? t('submit')}
      description={view?.owedLabel}
      closeLabel={tt('common.close')}
      footer={
        <Button
          label={saving ? t('saving') : submitLabel}
          onPress={() => void state.save()}
          disabled={saving || loading || empty || (!existing && state.sources.length === 0)}
          className="w-full"
        />
      }
    >
      <SheetBody scrollRef={scroll}>
        {state.loadError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {state.loadError}
          </Text>
        ) : loading || !view ? (
          <TwView className="gap-3">
            <Skeleton height={56} />
            <Skeleton height={56} />
            <Skeleton height={44} />
          </TwView>
        ) : empty ? (
          <Text className="text-sm text-on-surface-variant">{t('empty', { name: view.lenderName })}</Text>
        ) : (
          <>
            {existing ? (
              <TwView className="gap-1 rounded-card bg-track p-4">
                <Text weight="medium" className="text-sm">
                  {hidden ? maskMoneyText(existing.label) : existing.label}
                </Text>
                <Text className="text-xs text-on-surface-variant">{existing.hint}</Text>
              </TwView>
            ) : null}
            <LenderItems
              view={view}
              preview={preview}
              picked={state.picked}
              receiverId={state.receiverId}
              receiverMissing={state.receiverMissing > 0}
              onToggle={state.toggle}
              onReceiver={state.chooseReceiver}
              onReceiverY={(y) => (receiverY.current = y)}
            />
            {existing ? null : (
              <PaymentFields
                form={state.form}
                errors={state.errors}
                update={state.update}
                onAmountTyped={state.onAmountTyped}
                mode={EXPENSE}
                sources={state.sources}
                categories={state.categories}
                today={today}
              />
            )}
          </>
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
