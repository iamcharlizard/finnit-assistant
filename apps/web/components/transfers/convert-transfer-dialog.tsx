'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { Combobox } from '@finnit/ui/components/ui/combobox';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { accountLabel } from '@finnit/core/finance/accounts';
import { formatMoney } from '@finnit/core/finance/money';
import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { accountOptions } from '@finnit/core/new-entry/options';
import {
  CONVERT_TO_TRANSFER_MUTATION,
  candidatesIn,
  convertDirection,
  convertInput,
  proposedCandidate,
  type ConvertMode,
  type ConvertSource,
} from '@finnit/core/transfers/convert';
import { RESOLVE_TRANSFER_SUGGESTION_MUTATION } from '@finnit/core/transfers/suggestions';
import { ConvertCounterpartField } from './convert-counterpart-field';
import { RememberField } from './remember-field';
import { useConvertData, type FromSuggestion } from './use-convert-data';

/** The keys of transfers.convert that transfers.cardPayment words its own way. */
const CARD_PAYMENT_COPY: ReadonlySet<string> = new Set([
  'title',
  'descriptionOut',
  'descriptionIn',
  'noAccounts',
  'toAccount',
  'fromAccount',
  'submit',
  'saving',
]);

/**
 * "Convertir en transferencia": the movement was money moved between the
 * user's own accounts. The user picks the other account and, when that
 * account already has the opposite movement, which one it was; otherwise
 * that side is created. Mounted while open.
 */
export function ConvertTransferDialog({
  source,
  suggestion,
  mode = 'transfer',
  onClose,
  onConverted,
}: {
  source: ConvertSource;
  /** "Registrar como pago a tarjeta de crédito": the card side, its copy. */
  mode?: ConvertMode;
  suggestion?: FromSuggestion;
  onClose: () => void;
  onConverted: () => void;
}) {
  const exit = useDialogExit();
  const tt = useTranslations('transfers');
  // The card payment's own wording where it differs; the rest is shared.
  const tc = (key: string, values?: Record<string, string>) =>
    tt(
      `${mode === 'cardPayment' && CARD_PAYMENT_COPY.has(key) ? 'cardPayment' : 'convert'}.${key}` as 'convert.title',
      values,
    );
  const { t, locale } = useLocalizer();
  const {
    data,
    loadError,
    accountId,
    setAccountId,
    candidateId,
    setCandidateId,
  } = useConvertData(source, mode, suggestion);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [remember, setRemember] = React.useState(false);
  const [pattern, setPattern] = React.useState(suggestion?.pattern ?? '');
  const direction = convertDirection(source);

  const options = React.useMemo(
    () => (data ? accountOptions(data.targets) : []),
    [data],
  );
  const inAccount = data ? candidatesIn(data.candidates, accountId) : [];
  const account = data?.targets.find((a) => a.id === accountId) ?? null;
  const amount = formatMoney(source.amount, source.currency, locale);

  function chooseAccount(id: string | undefined) {
    const next = id ?? null;
    setAccountId(next);
    setCandidateId(
      data ? proposedCandidate(data.candidates, next, source) : null,
    );
    setError(null);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!accountId) {
      setError(tc('accountRequired'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (suggestion) {
        await gql(RESOLVE_TRANSFER_SUGGESTION_MUTATION, {
          id: suggestion.id,
          input: {
            action: 'to_account',
            accountId,
            counterpartTransactionId: candidateId,
            remember: remember && pattern.trim().length > 0,
            ...(remember && { pattern: pattern.trim() }),
          },
        });
      } else {
        await gql(CONVERT_TO_TRANSFER_MUTATION, {
          input: convertInput(source, accountId, candidateId),
        });
      }
      exit.after(onConverted)();
    } catch (e) {
      setError(requestErrorMessage(e, t));
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-lg"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{tc('title')}</DialogTitle>
            <DialogDescription>
              {tc(direction === 'out' ? 'descriptionOut' : 'descriptionIn', {
                amount,
              })}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {loadError ? (
              <p role="alert" className="text-sm text-expense">
                {loadError}
              </p>
            ) : !data ? (
              <p className="text-sm text-on-surface-variant" aria-live="polite">
                {tc('loading')}
              </p>
            ) : data.targets.length === 0 ? (
              <p className="text-sm text-on-surface-variant">
                {tc('noAccounts')}
              </p>
            ) : (
              <>
                <Combobox
                  label={tc(direction === 'out' ? 'toAccount' : 'fromAccount')}
                  options={options}
                  value={accountId ?? undefined}
                  onChange={chooseAccount}
                  placeholder={tc('accountPlaceholder')}
                  searchPlaceholder={tc('accountSearch')}
                  emptyText={tc('noResults')}
                />
                {account ? (
                  <ConvertCounterpartField
                    account={account}
                    candidates={inAccount}
                    candidateId={candidateId}
                    onCandidate={setCandidateId}
                    direction={direction}
                    amount={amount}
                    tc={tc}
                  />
                ) : null}
              </>
            )}

            {suggestion && data && data.targets.length > 0 ? (
              <RememberField
                remember={remember}
                pattern={pattern}
                onRemember={setRemember}
                onPattern={setPattern}
                hint={
                  account
                    ? tc('rememberHint', { account: accountLabel(account) })
                    : tc('rememberHintNoAccount')
                }
              />
            ) : null}

            {error ? (
              <p role="alert" className="text-sm text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={saving || !data || data.targets.length === 0}
            >
              {saving ? tc('saving') : tc('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
