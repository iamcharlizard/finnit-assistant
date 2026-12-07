import { useTranslations } from 'use-intl';

import type { LenderTarget } from '@finnit/core/debts/lender-payment';
import type { DayKey } from '@finnit/core/finance/dates';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Skeleton } from '@finnit/ui-native/components/ui/skeleton';
import { Text } from '@finnit/ui-native/components/ui/text';

import { PaymentFields } from '@/components/debts/payment/payment-fields';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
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
 * come ticked). Saving reloads lists and the widget. Mounted while open.
 */
export function LenderPaymentSheet({
  target,
  from,
  today,
  onClose,
  onSaved,
}: {
  target: LenderTarget;
  from?: LenderPaymentOrigin;
  today: DayKey;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('debts.lenderPayment');
  const { t: tt } = useLocalizer();
  const state = useLenderPayment({ target, from, today, onSaved });
  const { view, preview, saving } = state;
  const empty = view !== null && view.items.length === 0 && view.extras.length === 0;

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={view?.title ?? t('submit')}
      description={view?.owedLabel}
      closeLabel={tt('common.close')}
      footer={
        <Button
          label={saving ? t('saving') : t('submit')}
          onPress={() => void state.save()}
          disabled={saving || !view || empty || state.sources.length === 0}
          className="w-full"
        />
      }
    >
      <SheetBody>
        {state.loadError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {state.loadError}
          </Text>
        ) : !view ? (
          <TwView className="gap-3">
            <Skeleton height={56} />
            <Skeleton height={56} />
            <Skeleton height={44} />
          </TwView>
        ) : empty ? (
          <Text className="text-sm text-on-surface-variant">{t('empty', { name: view.lenderName })}</Text>
        ) : (
          <>
            <LenderItems
              view={view}
              preview={preview}
              picked={state.picked}
              receiverId={state.receiverId}
              onToggle={state.toggle}
              onReceiver={state.chooseReceiver}
            />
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
