'use client';

import { RadioOption } from '@finnit/ui/components/ui/radio-option';

import { accountLabel } from '@finnit/core/finance/accounts';
import { dayKeyOf, shortDate } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import { transactionTitle } from '@finnit/core/finance/transactions';
import type { ApiTransaction } from '@finnit/core/finance/types';
import type { EntryAccount } from '@finnit/core/new-entry/graphql';
import { useLocalizer } from '@/lib/i18n/client';

/**
 * The other side in the picked account: one of the movements already there,
 * or "create it" (said as a sentence when there is none to pick).
 */
export function ConvertCounterpartField({
  account,
  candidates,
  candidateId,
  onCandidate,
  direction,
  amount,
  tc,
}: {
  account: EntryAccount;
  /** The movements in `account` that may be the other side. */
  candidates: ApiTransaction[];
  candidateId: string | null;
  onCandidate: (id: string | null) => void;
  direction: 'in' | 'out';
  /** The converted amount, formatted. */
  amount: string;
  /** The dialog's copy (the card payment words some keys its own way). */
  tc: (key: string, values?: Record<string, string>) => string;
}) {
  const { t, locale } = useLocalizer();
  if (candidates.length === 0) {
    return (
      <p className="px-1 text-sm text-on-surface-variant">
        {tc(direction === 'out' ? 'willCreateIn' : 'willCreateOut', {
          account: accountLabel(account),
          amount,
        })}
      </p>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 px-1 text-sm text-on-surface-variant">
        {tc('found', { account: accountLabel(account) })}
      </legend>
      <div role="radiogroup" className="flex flex-col gap-2">
        {candidates.map((candidate) => (
          <RadioOption
            key={candidate.id}
            selected={candidateId === candidate.id}
            title={transactionTitle(candidate, t)}
            meta={`${shortDate(dayKeyOf(candidate.txnDate), locale)} · ${formatMoney(candidate.amount, candidate.currency, locale)}`}
            onSelect={() => onCandidate(candidate.id)}
          />
        ))}
        <RadioOption
          selected={candidateId === null}
          title={tc('createInstead')}
          meta={tc('createInsteadHint')}
          onSelect={() => onCandidate(null)}
        />
      </div>
    </fieldset>
  );
}
