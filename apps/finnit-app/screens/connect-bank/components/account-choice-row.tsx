import { CircleCheck, CreditCard, Landmark, PiggyBank } from 'lucide-react-native';
import { useTranslations } from 'use-intl';
import type { AccountChoice, ConnectedAccount } from '@finnit/bank-connect';

import { DEFAULT_CURRENCY, formatMoney } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import type { FinnitAccount } from '@/lib/graphql/queries/bank-connect';
import { useLocale } from '@/lib/i18n/i18n-provider';

/** Syncfy's account types → `bankConnect.accountTypes.<key>`. */
const ACCOUNT_TYPE_KEYS = {
  'Credit Card': 'creditCard',
  Checking: 'checking',
  Savings: 'savings',
  Investment: 'investment',
  Loan: 'loan',
} as const;

function accountTypeKey(type: string | null | undefined) {
  return type && Object.hasOwn(ACCOUNT_TYPE_KEYS, type)
    ? ACCOUNT_TYPE_KEYS[type as keyof typeof ACCOUNT_TYPE_KEYS]
    : null;
}

function iconFor(type?: string | null) {
  if (type === 'Credit Card') return CreditCard;
  if (type === 'Savings') return PiggyBank;
  return Landmark;
}

const encode = (choice: AccountChoice) => (typeof choice === 'string' ? choice : `account:${choice.accountId}`);
const decode = (value: string): AccountChoice =>
  value.startsWith('account:') ? { accountId: value.slice(8) } : (value as 'create' | 'skip');

/** A bank account and where it imports into: a new Finnit account, an existing one or nowhere. */
export function AccountChoiceRow({
  account,
  value,
  accounts,
  onChange,
}: {
  account: ConnectedAccount;
  value: AccountChoice;
  /** The user's Finnit accounts (empty while loading or when they couldn't load). */
  accounts: FinnitAccount[];
  onChange: (choice: AccountChoice) => void;
}) {
  const t = useTranslations();
  const { locale } = useLocale();
  const typeKey = accountTypeKey(account.type);
  const typeLabel = typeKey ? t(`bankConnect.accountTypes.${typeKey}`) : (account.type ?? '');
  const name = account.name || typeLabel || t('bankConnect.link.accountFallback');
  const subtitle = [typeLabel, account.mask ? `•••• ${account.mask}` : null].filter(Boolean).join(' · ');

  const options = [
    { value: 'create', label: t('bankConnect.link.create') },
    ...accounts.map((a) => ({ value: `account:${a.id}`, label: a.name, hint: t('bankConnect.link.linkExisting') })),
    { value: 'skip', label: t('bankConnect.link.skip') },
  ];

  return (
    <TwView className="gap-3 rounded-xl bg-track p-4">
      <TwView className="flex-row items-start gap-3">
        <Icon icon={iconFor(account.type)} size={22} color="--brand-ink" />
        <TwView className="flex-1">
          <Text weight="medium">{name}</Text>
          {subtitle ? <Text className="text-sm text-on-surface-variant">{subtitle}</Text> : null}
        </TwView>
        {typeof account.balance === 'number' ? (
          <Text weight="bold">{formatMoney(account.balance, account.currency || DEFAULT_CURRENCY, locale)}</Text>
        ) : null}
      </TwView>
      {account.accountId ? (
        <TwView className="flex-row items-center gap-1.5">
          <Icon icon={CircleCheck} size={16} color="--income" />
          <Text weight="medium" className="text-sm text-income">
            {t('bankConnect.link.alreadyLinked')}
          </Text>
        </TwView>
      ) : (
        <Select
          options={options}
          value={encode(value)}
          onValueChange={(next) => onChange(decode(next))}
          title={t('bankConnect.app.choiceTitle', { name })}
          closeLabel={t('common.close')}
        />
      )}
    </TwView>
  );
}
