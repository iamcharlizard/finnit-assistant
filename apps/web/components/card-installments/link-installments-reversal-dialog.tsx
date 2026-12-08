'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';
import { Button } from '@finnit/ui/components/ui/button';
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

import { ChoiceOption } from '@/components/loan-links/choice-option';
import {
  installmentsReversalDescription,
  linkInstallmentsReversal,
  loadInstallmentsReversalOptions,
  toInstallmentsReversalView,
  unlinkInstallmentsReversal,
  type ApiInstallmentsReversalCandidate,
  type ApiInstallmentsReversalOptions,
} from '@finnit/core/debts/installments-reversal';
import { formatMoney } from '@finnit/core/finance/money';
import { transactionErrorMessage } from '@finnit/core/transaction-detail/api';
import { linkErrorMessage } from '@finnit/core/transaction-detail/link-errors';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { InstallmentsReversalLinked } from './installments-reversal-linked';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; options: ApiInstallmentsReversalOptions };

/**
 * "Es el paso a meses de…" from a credit on a credit card: the bank
 * returned a purchase when it moved to installments. The card's purchases
 * of that amount are listed (the one that fits comes picked, "Sugerida"):
 * a purchase in installments is linked here; an expense without one hands
 * over to the new debt form ("Crear compra a meses"). Already linked, it
 * says to what and offers to unlink (after a confirmation). Mounted while
 * open.
 */
export function LinkInstallmentsReversalDialog({
  transaction,
  onClose,
  onChanged,
  onCreate,
}: {
  transaction: {
    id: string;
    amount: number;
    currency: string;
    txnDate: string;
  };
  onClose: () => void;
  /** Linked or unlinked: the toast's text. */
  onChanged: (message: string) => void;
  /** Opens "Nueva deuda" on a purchase in installments made from it. */
  onCreate: (candidate: ApiInstallmentsReversalCandidate) => void;
}) {
  const exit = useDialogExit();
  const l = useLocalizer();
  const t = useTranslations('transaction.installmentsReversal');
  const [state, setState] = React.useState<State>({ status: 'loading' });
  const [pickedKey, setPickedKey] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    loadInstallmentsReversalOptions(transaction.id, gql)
      .then((options) => {
        if (!live) return;
        setState({ status: 'ready', options });
        setPickedKey(
          toInstallmentsReversalView(options, transaction.currency, l)
            .initialKey,
        );
      })
      .catch((e: unknown) => {
        if (live) {
          setState({
            status: 'error',
            message: linkErrorMessage(e, l.t, transactionErrorMessage),
          });
        }
      });
    return () => {
      live = false;
    };
  }, [transaction.id, transaction.currency, l]);

  const options = state.status === 'ready' ? state.options : null;
  const view = options
    ? toInstallmentsReversalView(options, transaction.currency, l)
    : null;
  const picked = view?.rows.find((row) => row.key === pickedKey) ?? null;
  const linked = options?.linked ?? null;

  /** Runs a change; its answer is the toast's text. */
  async function run(action: () => Promise<string>) {
    setSaving(true);
    setError(null);
    try {
      const message = await action();
      exit.after(onChanged)(message);
    } catch (e) {
      setError(linkErrorMessage(e, l.t, transactionErrorMessage));
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!picked) return;
    const { candidate } = picked;
    const debtId = candidate.debtId;
    if (picked.action === 'create' || !debtId) {
      exit.close(() => onCreate(candidate));
      return;
    }
    void run(async () => {
      const plan = await linkInstallmentsReversal(
        transaction.id,
        debtId,
        candidate.purchaseTransactionId,
        gql,
      );
      return t('done', { name: plan.name });
    });
  }

  function unlink(debtId: string) {
    void run(async () => {
      const plan = await unlinkInstallmentsReversal(debtId, gql);
      return t('unlinked', { name: plan.name });
    });
  }

  const loadingText = t('loading', {
    amount: formatMoney(
      Math.abs(transaction.amount),
      transaction.currency,
      l.locale,
    ),
  });

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !saving && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={l.t('common.close')}
        className="sm:max-w-lg"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>
              {installmentsReversalDescription(transaction, l)}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            {state.status === 'loading' ? (
              <p className="text-sm text-on-surface-variant" aria-live="polite">
                {loadingText}
              </p>
            ) : null}
            {state.status === 'error' ? (
              <p role="alert" className="text-sm text-expense">
                {state.message}
              </p>
            ) : null}

            {view?.linked && linked ? (
              <InstallmentsReversalLinked
                text={view.linked}
                saving={saving}
                onUnlink={() => unlink(linked.debtId)}
              />
            ) : null}

            {view && !linked && view.rows.length === 0 ? (
              <p className="text-sm text-on-surface-variant">{view.empty}</p>
            ) : null}

            {view && !linked && view.rows.length > 0 ? (
              <div
                role="radiogroup"
                aria-label={t('title')}
                className="flex flex-col gap-2"
              >
                {view.rows.map((row) => (
                  <ChoiceOption
                    key={row.key}
                    selected={pickedKey === row.key}
                    title={row.title}
                    meta={row.meta}
                    badges={
                      row.proposed ? (
                        <Badge variant="brand">{t('proposed')}</Badge>
                      ) : null
                    }
                    onSelect={() => setPickedKey(row.key)}
                  />
                ))}
              </div>
            ) : null}

            {picked?.hint && !linked ? (
              <p className="px-1 text-xs text-on-surface-variant">
                {picked.hint}
              </p>
            ) : null}

            {error ? (
              <p role="alert" className="text-sm text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {l.t('common.cancel')}
              </Button>
            </DialogClose>
            {!linked ? (
              <Button type="submit" disabled={!picked || saving}>
                {picked?.action === 'create' ? t('create') : t('submit')}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
