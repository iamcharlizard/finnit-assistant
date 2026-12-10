import { useTranslations } from 'use-intl';
import { Plus } from 'lucide-react-native';

import {
  emptyMsiRow,
  msiPreview,
  msiRowRemaining,
  validateMsiRows,
  type MsiErrorCode,
  type MsiRow,
} from '@finnit/core/accounts/form';
import { NAME_MAX } from '@finnit/core/debts/form';
import { formatMoney } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { NumberInput } from '@finnit/ui-native/components/ui/number-input';
import { SwitchField } from '@finnit/ui-native/components/ui/switch-field';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import type { AccountFieldsProps } from './types';

/**
 * A new card's "Compras a meses en curso": purchases in installments it
 * already carries (concept, monthly amount, total months and months left),
 * each saved as a card purchase in installments, and whether the debt
 * typed above already includes what's left of them. Row errors show once
 * the user tried to create the card (`showRowErrors`).
 */
export function MsiRows({
  form,
  errors,
  update,
  err,
  showRowErrors,
}: AccountFieldsProps & { showRowErrors: boolean }) {
  const tm = useTranslations('accounts.wizard.msi');
  const { locale } = useLocalizer();
  const rows = form.msiRows ?? [];
  const included = form.msiIncluded ?? true;
  const rowErrors = showRowErrors ? validateMsiRows(rows) : [];
  const preview = msiPreview(form);
  const money = (amount: number) => formatMoney(amount, form.currency, locale);
  const rowError = (code: MsiErrorCode | undefined) => (code ? tm(`errors.${code}`) : undefined);

  const setRow = (index: number, patch: Partial<MsiRow>) =>
    update({ msiRows: rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });

  return (
    <TwView className="gap-3">
      <TwView className="gap-1 px-1">
        <Text weight="bold" className="text-sm">
          {tm('title')}
        </Text>
        <Text className="text-xs text-on-surface-variant">{tm('hint')}</Text>
      </TwView>

      {rows.map((row, index) => {
        const found = rowErrors[index] ?? {};
        const remaining = msiRowRemaining(row);
        return (
          <TwView key={index} className="gap-3 rounded-2xl border border-outline p-3">
            <Input
              label={tm('name')}
              placeholder={tm('namePlaceholder')}
              value={row.name}
              maxLength={NAME_MAX}
              onChangeText={(name) => setRow(index, { name })}
              error={rowError(found.name)}
            />
            <MoneyInput
              label={tm('monthly')}
              value={row.monthly}
              currency={form.currency}
              onValueChange={(monthly) => setRow(index, { monthly })}
              error={rowError(found.monthly)}
            />
            <TwView className="flex-row gap-3">
              <NumberInput
                className="flex-1"
                label={tm('totalMonths')}
                value={row.totalMonths}
                maxDigits={2}
                onValueChange={(totalMonths) => setRow(index, { totalMonths })}
                error={rowError(found.totalMonths)}
              />
              <NumberInput
                className="flex-1"
                label={tm('monthsLeft')}
                value={row.monthsLeft}
                maxDigits={2}
                onValueChange={(monthsLeft) => setRow(index, { monthsLeft })}
                error={rowError(found.monthsLeft)}
              />
            </TwView>
            <Text className="px-1 text-xs text-on-surface-variant">{tm('monthsLeftHint')}</Text>
            <TwView className="flex-row items-center justify-between gap-3">
              <Text className="px-1 text-xs text-on-surface-variant">
                {remaining > 0 ? tm('remaining', { amount: money(remaining) }) : ''}
              </Text>
              <Button
                variant="ghost"
                size="sm"
                label={tm('remove')}
                onPress={() => update({ msiRows: rows.filter((_, i) => i !== index) })}
              />
            </TwView>
          </TwView>
        );
      })}

      <Button
        variant="outline"
        size="sm"
        icon={Plus}
        label={tm('add')}
        onPress={() => update({ msiRows: [...rows, emptyMsiRow()] })}
      />

      {preview ? (
        <TwView className="gap-2">
          <SwitchField
            label={tm('included')}
            hint={tm('includedHint')}
            checked={included}
            onCheckedChange={(msiIncluded) => update({ msiIncluded })}
          />
          <Text className="px-1 text-xs text-on-surface-variant">
            {tm('remaining', { amount: money(preview.remaining) })}
            {' · '}
            {included
              ? tm('preview', { amount: money(preview.withoutMsi) })
              : tm('totalDebt', { amount: money(preview.total) })}
          </Text>
        </TwView>
      ) : null}

      {errors.msi ? (
        <Text accessibilityRole="alert" className="px-1 text-xs text-expense">
          {err(errors.msi)}
        </Text>
      ) : null}
    </TwView>
  );
}
