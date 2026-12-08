import * as React from 'react';

import { accountErrorMessage, balanceDifference, balanceFromTyped, setAccountBalance } from '@finnit/core/accounts/api';
import type { AccountSummary } from '@finnit/core/accounts/view';
import { formatMoney } from '@finnit/core/finance/money';
import { parseAmount } from '@finnit/core/new-entry/form';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { MoneyInput } from '@finnit/ui-native/components/ui/money-input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useMaskMoney } from '@/lib/privacy/use-masked';

/**
 * "Actualizar saldo" (the web's BalanceUpdateDialog): sets an account's
 * balance to what the bank shows (credit cards: what is owed). The API
 * records the difference as an adjustment. Mounted while open. It needs a
 * connection: offline the API's answer is the error shown.
 */
export function BalanceUpdateSheet({
  account,
  onClose,
  onSaved,
}: {
  account: AccountSummary;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useLocalizer();
  const gql = useGql();
  // "Ocultar montos": the current balance (and the difference, which tells it) masked.
  const maskMoney = useMaskMoney();
  const isCredit = account.type === 'credit';
  // The balance as the API stores it (credit cards: negative owed).
  const current = isCredit ? -account.amount : account.amount;
  const [typed, setTyped] = React.useState('');
  const [note, setNote] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const value = parseAmount(typed);
  const target = value === null ? null : balanceFromTyped(value, isCredit);
  const difference = target === null ? null : balanceDifference(current, target);

  async function submit() {
    if (target === null || difference === null) {
      setError(t('accounts.balanceUpdate.required'));
      return;
    }
    if (difference === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await setAccountBalance(account.id, { balance: target, description: note }, gql);
      onSaved();
    } catch (failure) {
      setError(accountErrorMessage(failure, t) || t('accounts.balanceUpdate.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => !next && !saving && onClose()}
      title={t('accounts.balanceUpdate.title')}
      description={t('accounts.balanceUpdate.description')}
      closeLabel={t('common.close')}
      footer={
        <TwView className="flex-row gap-2">
          <Button variant="outline" label={t('common.cancel')} disabled={saving} onPress={onClose} className="flex-1" />
          <Button variant="secondary" label={t('accounts.balanceUpdate.save')} disabled={saving} onPress={() => void submit()} className="flex-1" />
        </TwView>
      }
    >
      <SheetBody>
        <TwView className="gap-4">
          <TwView className="gap-1">
            <MoneyInput
              label={t(isCredit ? 'accounts.balanceUpdate.owed' : 'accounts.balanceUpdate.balance')}
              currency={account.currency}
              value={typed}
              autoFocus
              onValueChange={(next) => {
                setTyped(next);
                setError(null);
              }}
              error={error ?? undefined}
            />
            <Text className="px-1 text-xs text-on-surface-variant">{t('accounts.balanceUpdate.current', { amount: maskMoney(account.balance) })}</Text>
            {difference !== null ? (
              <Text accessibilityLiveRegion="polite" weight="bold" className="px-1 text-sm">
                {difference === 0
                  ? t('accounts.balanceUpdate.noChange')
                  : t('accounts.balanceUpdate.difference', {
                      amount: maskMoney(formatMoney(difference, account.currency, locale, { sign: 'always' })),
                    })}
              </Text>
            ) : null}
          </TwView>
          <Input
            label={t('accounts.balanceUpdate.note')}
            value={note}
            maxLength={120}
            autoComplete="off"
            placeholder={t('accounts.balanceUpdate.notePlaceholder')}
            onChangeText={setNote}
          />
          {account.linked ? <Text className="px-1 text-xs text-on-surface-variant">{t('accounts.balanceUpdate.linkedHint')}</Text> : null}
        </TwView>
      </SheetBody>
    </Sheet>
  );
}
