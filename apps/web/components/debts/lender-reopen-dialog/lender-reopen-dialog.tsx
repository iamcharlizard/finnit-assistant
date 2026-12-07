'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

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

import { LenderItemsList } from '@/components/debts/lender-payment-dialog/components/lender-items-list';
import { LenderReceiverField } from '@/components/debts/lender-payment-dialog/components/lender-receiver-field';
import { LenderNote } from '@/components/debts/lender-payment-dialog/components/lender-payment-summary';
import { useLocalizer } from '@/lib/i18n/client';
import { useLenderReopen } from './use-lender-reopen';

const RECEIVER_FIELD_ID = 'lender-reopen-receiver';

/**
 * "Reabrir pago" of a personal loan: the payment goes back to open and the
 * money it had moves to another payment of the same person. The user ticks
 * the payments that take it (and, when money is still left, the one that
 * receives the rest); with none ticked it goes to the oldest. A payment
 * with no money on it just reopens. Mounted while open.
 */
export function LenderReopenDialog({
  itemId,
  onClose,
  onSaved,
}: {
  /** The installment (`<chargeId>#<n>`) or scheduled payment reopened. */
  itemId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tr = useTranslations('debts.lenderReopen');
  const state = useLenderReopen(itemId);
  const { view, loadError, preview, saving, submitError, receiverId } = state;
  const asksReceiver =
    view !== null &&
    !view.nothingToMove &&
    state.picked.length > 0 &&
    (Boolean(preview?.needsReceiver) || receiverId !== null);
  const blocked = !preview?.canSave && !preview?.needsReceiver;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void state.save(exit.after(onSaved));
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
            <DialogTitle>{view?.title ?? tr('title')}</DialogTitle>
            <DialogDescription>
              {view ? view.note : t('common.loading')}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
            {loadError ? (
              <p role="alert" className="text-[13px] text-expense">
                {loadError}
              </p>
            ) : view && !view.nothingToMove ? (
              <>
                <LenderItemsList
                  view={view.receivers}
                  picked={state.picked}
                  results={preview?.results}
                  receiverId={receiverId}
                  onToggle={state.toggle}
                  title={tr('itemsTitle')}
                  hint={tr('itemsHint')}
                />
                <LenderNote
                  note={preview?.note ?? null}
                  warning={preview?.error != null}
                />
                {asksReceiver ? (
                  <LenderReceiverField
                    id={RECEIVER_FIELD_ID}
                    view={view.receivers}
                    receiverIds={state.receiverIds}
                    receiverId={receiverId}
                    onChoose={state.chooseReceiver}
                    ask={state.receiverAsk}
                  />
                ) : null}
              </>
            ) : view ? null : (
              <p aria-busy className="text-sm text-on-surface-variant">
                {t('common.loading')}
              </p>
            )}

            {submitError ? (
              <p role="alert" className="text-[13px] text-expense">
                {submitError}
              </p>
            ) : null}
          </DialogBody>

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="secondary"
              disabled={saving || !view || blocked}
            >
              {saving
                ? tr('saving')
                : view?.nothingToMove
                  ? tr('title')
                  : tr('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
