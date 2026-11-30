import * as React from 'react';
import { useTranslations } from 'use-intl';

import { debtErrorMessage, updateChargeInstallment } from '@finnit/core/debts/api';
import { installmentDateOptions, type ChargeInstallmentRow } from '@finnit/core/debts/charge-schedule-view';
import type { ApiDebtDetail, ApiLoanScheduleItem } from '@finnit/core/debts/types';
import { fullDate, type DayKey } from '@finnit/core/finance/dates';
import { parseAmount } from '@finnit/core/new-entry/form';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * One payment of a financed purchase: another of the loan's due dates
 * (after the previous payment; with "mover también los siguientes" the
 * next ones move by as many dates) and its amount. Works offline (the
 * change waits in the outbox). Mounted while open.
 */
export function ChargeInstallmentEditSheet({
  debt,
  schedule,
  rows,
  row,
  onClose,
  onSaved,
}: {
  debt: ApiDebtDetail;
  schedule: ApiLoanScheduleItem[];
  /** Every payment of the purchase (to know its neighbours). */
  rows: ChargeInstallmentRow[];
  row: ChargeInstallmentRow & { id: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const te = useTranslations('debts.chargeSchedule.edit');
  const { t, locale } = useLocalizer();
  const gql = useGql();
  const [day, setDay] = React.useState<DayKey>(row.dueDate);
  const [amount, setAmount] = React.useState(row.amount.toFixed(2));
  const [shift, setShift] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const isLast = row.number >= Math.max(...rows.map((r) => r.number));
  const options = React.useMemo(
    () => installmentDateOptions(debt, schedule, rows, row.number, shift && !isLast),
    [debt, schedule, rows, row.number, shift, isLast],
  );
  // A date that no longer fits once "move the next ones" is off goes back to its own.
  const chosen = options.includes(day) ? day : row.dueDate;
  const value = parseAmount(amount);
  const amountError = value === null || value <= 0 ? te('amountRequired') : undefined;

  async function save() {
    if (amountError || value === null) return;
    setSaving(true);
    setError(null);
    try {
      await updateChargeInstallment(
        {
          id: row.id,
          ...(chosen !== row.dueDate && { dueDate: chosen }),
          ...(value !== row.amount && { amount: value }),
          shiftFollowing: shift && !isLast,
        },
        gql,
      );
      onSaved();
    } catch (cause) {
      setError(debtErrorMessage(cause, t));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={te('title', { number: row.number, total: row.of })}
      description={te('description')}
      closeLabel={t('common.close')}
      footer={<Button label={saving ? te('saving') : te('save')} onPress={() => void save()} disabled={saving} className="w-full" />}
    >
      <SheetBody>
        <Select
          label={te('date')}
          title={te('date')}
          options={options.map((option) => ({ value: option, label: fullDate(option, locale) }))}
          value={chosen}
          onValueChange={(next) => setDay(next)}
          closeLabel={t('common.close')}
        />
        <MoneyInput label={te('amount')} value={amount} onValueChange={setAmount} error={amountError} />
        {isLast ? null : (
          <TwView className="flex-row items-center gap-3">
            <Text className="flex-1 text-sm">{te('shift')}</Text>
            <Switch checked={shift} onCheckedChange={setShift} accessibilityLabel={te('shift')} />
          </TwView>
        )}
        {error ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {error}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
