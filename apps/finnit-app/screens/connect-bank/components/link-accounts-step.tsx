import * as React from 'react';
import { useQuery } from 'urql';
import { useTranslations } from 'use-intl';
import type { AccountChoice, ConnectedAccount, ConnectedBank } from '@finnit/bank-connect';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';

import { FINNIT_ACCOUNTS_QUERY, type FinnitAccountsResult } from '@/lib/graphql/queries/bank-connect';
import { AccountChoiceRow } from './account-choice-row';
import { AlertMessage } from './alert-message';
import { StepHeading } from './step-heading';

/** Cards and checking accounts are imported by default; empty savings are not. */
function defaultChoice(account: ConnectedAccount): AccountChoice {
  if (account.type === 'Savings' && !account.balance) return 'skip';
  return 'create';
}

/** Choose what each bank account imports into, then import its movements. */
export function LinkAccountsStep({
  bank,
  message,
  onSubmit,
}: {
  bank: ConnectedBank;
  message?: string;
  onSubmit: (choices: Record<string, AccountChoice>) => void;
}) {
  const t = useTranslations('bankConnect');
  const [{ data, error }] = useQuery<FinnitAccountsResult>({
    query: FINNIT_ACCOUNTS_QUERY,
    requestPolicy: 'network-only',
  });
  const accounts = data?.accounts.edges.map((edge) => edge.node) ?? [];
  const [choices, setChoices] = React.useState<Record<string, AccountChoice>>(() =>
    Object.fromEntries(bank.accounts.map((a) => [a.id, defaultChoice(a)])),
  );
  const toImport = bank.accounts.filter((a) => !a.accountId && choices[a.id] !== 'skip').length;

  return (
    <TwView className="gap-5">
      <StepHeading
        title={t('link.title')}
        hint={t('link.found', { count: bank.accounts.length, bank: bank.institution ?? t('done.yourBank') })}
      />
      {message ? <AlertMessage message={message} /> : null}
      {error && !data ? <AlertMessage message={t('app.accountsFailed')} /> : null}
      <TwView className="gap-3">
        {bank.accounts.map((account) => (
          <AccountChoiceRow
            key={account.id}
            account={account}
            value={choices[account.id] ?? 'skip'}
            accounts={accounts}
            onChange={(choice) => setChoices((c) => ({ ...c, [account.id]: choice }))}
          />
        ))}
      </TwView>
      <Button
        variant="secondary"
        label={toImport ? t('link.import') : t('link.finish')}
        onPress={() => onSubmit(choices)}
      />
    </TwView>
  );
}
