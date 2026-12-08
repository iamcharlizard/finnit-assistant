import * as React from 'react';
import { useTranslations } from 'use-intl';
import { CalendarCheck } from 'lucide-react-native';

import type { EntryDraft } from '@finnit/core/new-entry/form';
import { prefillForPayment, type PayableOption } from '@finnit/core/recurring/pay';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Collapsible } from '@finnit/ui-native/components/ui/collapsible';
import { CollapsibleHeading } from '@finnit/ui-native/components/ui/collapsible-heading';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useMaskMoney } from '@/lib/privacy/use-masked';

const NONE = 'none';

/** "Pago de Netflix · 12 dic": what the expense is paying, above the form. */
export function PaysBand({ option }: { option: PayableOption }) {
  const t = useTranslations('newEntry.pays');
  return (
    <TwView className="gap-1 rounded-xl bg-brand-10 p-3">
      <TwView className="flex-row items-center gap-2">
        <Icon icon={CalendarCheck} size={16} color="--brand-ink" />
        <Text weight="medium" className="flex-1 text-sm">
          {t(option.debtId ? 'bandLoan' : 'band', { name: option.label })}
        </Text>
      </TwView>
      {option.debtId ? <Text className="text-xs text-on-surface-variant">{t('loanNote')}</Text> : null}
    </TwView>
  );
}

/**
 * "Avanzado" in the expense form: "Es el pago de…", the scheduled payment
 * (a recurring expense's or a loan's) this expense pays. Picking one fills
 * what is still empty with it; saving marks it paid with the expense.
 * Coming from a payment ("Registrar el gasto") it is fixed.
 */
export function PaysField({
  draft,
  onChange,
  options,
  locked,
}: {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  options: PayableOption[];
  locked: boolean;
}) {
  const t = useTranslations('newEntry.pays');
  const tc = useTranslations('common');
  const maskMoney = useMaskMoney();
  const [open, setOpen] = React.useState(Boolean(draft.pays));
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
          value={draft.pays ?? NONE}
          onValueChange={(value) => {
            const option = options.find((o) => o.occurrenceId === value);
            onChange(option ? prefillForPayment(option, draft) : { ...draft, pays: null });
          }}
          placeholder={t('placeholder')}
          searchable={items.length > 6}
          closeLabel={tc('close')}
          disabled={locked}
        />
        <Text className="px-1 text-xs text-on-surface-variant">{locked ? t('locked') : t('hint')}</Text>
      </Collapsible>
    </TwView>
  );
}
