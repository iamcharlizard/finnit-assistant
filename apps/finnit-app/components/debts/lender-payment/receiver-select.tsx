import type * as React from 'react';
import { useTranslations } from 'use-intl';

import type { LenderPaymentView } from '@finnit/core/debts/lender-payment';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Select } from '@finnit/ui-native/components/ui/select';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * "Aplicar lo que sobra a": the open item that receives the money left
 * over. `missing` (saved without one) marks it with the error; `onY` gives
 * its position in its parent, so the sheet can scroll to it.
 */
export function ReceiverSelect({
  view,
  ids,
  value,
  missing,
  onChange,
  onY,
}: {
  view: LenderPaymentView;
  /** The items that can receive it. */
  ids: readonly string[];
  value: string | null;
  missing: boolean;
  onChange: (id: string) => void;
  onY?: (y: number) => void;
}): React.ReactElement {
  const t = useTranslations('debts.lenderPayment');
  const { t: tt } = useLocalizer();
  const byId = new Map(view.items.map((item) => [item.id, item]));
  const options = ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [{ value: id, label: item.concept, hint: `${item.dateLabel} · ${item.dueLabel}` }] : [];
  });
  return (
    <TwView onLayout={(event) => onY?.(event.nativeEvent.layout.y)}>
      <Select
        label={t('receiver')}
        title={t('receiver')}
        options={options}
        value={value && options.some((o) => o.value === value) ? value : null}
        onValueChange={onChange}
        placeholder={t('receiverPlaceholder')}
        error={missing ? t('errors.needsReceiver') : undefined}
        closeLabel={tt('common.close')}
      />
    </TwView>
  );
}
