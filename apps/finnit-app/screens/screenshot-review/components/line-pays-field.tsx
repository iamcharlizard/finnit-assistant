import * as React from 'react';
import { useTranslations } from 'use-intl';

import type { PayableOption } from '@finnit/core/recurring/pay';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useMaskMoney } from '@/lib/privacy/use-masked';

const NONE = 'none';

/**
 * "Avanzado" in a read movement's editor: "Es el pago de…", the scheduled
 * payment (a recurring expense's or a loan's) it pays, as in the expense
 * form. Saving the screenshot marks it paid with the movement.
 */
export function LinePaysField({
  value,
  options,
  onChange,
}: {
  value: string | null;
  options: PayableOption[];
  onChange: (option: PayableOption | null) => void;
}) {
  const t = useTranslations('newEntry.pays');
  const tc = useTranslations('common');
  const maskMoney = useMaskMoney();
  const [open, setOpen] = React.useState(Boolean(value));
  const items = React.useMemo(
    () => [
      { value: NONE, label: t('none') },
      ...options.map((o) => ({
        value: o.occurrenceId,
        label: o.label,
        hint: [maskMoney(o.amountLabel), o.debtId ? t('loan') : null, o.paidWithoutExpense ? t('paidWithoutExpense') : null]
          .filter(Boolean)
          .join(' · '),
      })),
    ],
    [options, t, maskMoney],
  );
  return (
    <TwView>
      <CollapsibleHeading size="base" className="px-1" title={t('advanced')} collapsed={!open} onToggle={() => setOpen((v) => !v)} />
      <Collapsible open={open} contentStyle={{ gap: 6, paddingTop: 12 }}>
        <Select
          label={t('field')}
          options={items}
          value={value ?? NONE}
          onValueChange={(next) => onChange(options.find((o) => o.occurrenceId === next) ?? null)}
          placeholder={t('placeholder')}
          searchable={items.length > 6}
          closeLabel={tc('close')}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{t('hint')}</Text>
      </Collapsible>
    </TwView>
  );
}
