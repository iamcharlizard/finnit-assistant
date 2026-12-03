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

import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import {
  duplicateCandidates,
  mergeTransactions,
  type MergeNameFrom,
} from '@finnit/core/duplicates/request';
import { mergePlan } from '@finnit/core/duplicates/view';
import type { ApiTransaction } from '@finnit/core/finance/types';
import { transactionErrorMessage } from '@finnit/core/transaction-detail/api';
import { MergePickStep } from './merge-pick-step';
import { MergePlanView } from './merge-plan-view';

/** Days apart two records of the same money may be (the API's window). */
const DAYS = 3;

/**
 * "Marcar como duplicado": the same money recorded twice. The user picks
 * the other record (or comes with it, from a suggestion), sees which one
 * stays (the bank's) and which goes, chooses the name to show and merges.
 * Mounted while open.
 */
export function MergeDuplicateDialog({
  transaction,
  other: givenOther,
  onClose,
  onMerged,
}: {
  transaction: ApiTransaction;
  /** Already known (a suggestion): skips the picking step. */
  other?: ApiTransaction;
  onClose: () => void;
  /** With the id of the movement that stays. */
  onMerged: (keptId: string) => void;
}) {
  const exit = useDialogExit();
  const l = useLocalizer();
  const td = useTranslations('duplicates.dialog');
  const [candidates, setCandidates] = React.useState<ApiTransaction[] | null>(
    givenOther ? [givenOther] : null,
  );
  const [otherId, setOtherId] = React.useState<string | null>(
    givenOther?.id ?? null,
  );
  const [picked, setPicked] = React.useState(Boolean(givenOther));
  const [nameFrom, setNameFrom] = React.useState<MergeNameFrom | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (givenOther) return;
    let live = true;
    duplicateCandidates(transaction.id, gql)
      .then((rows) => {
        if (!live) return;
        setCandidates(rows);
        if (rows.length === 1) setOtherId(rows[0]!.id);
      })
      .catch((e: unknown) => live && setError(transactionErrorMessage(e, l.t)));
    return () => {
      live = false;
    };
  }, [transaction.id, givenOther, l.t]);

  const other = candidates?.find((c) => c.id === otherId) ?? null;
  const plan = other ? mergePlan(transaction, other, l) : null;
  const chosenName = nameFrom ?? plan?.defaultName ?? 'keep';

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!picked) {
      if (other) setPicked(true);
      return;
    }
    if (!plan || plan.blocked) return;
    setSaving(true);
    setError(null);
    try {
      const kept = await mergeTransactions(
        { keepId: plan.keep.id, dropId: plan.drop.id, nameFrom: chosenName },
        gql,
      );
      exit.after(onMerged)(kept);
    } catch (e) {
      setError(transactionErrorMessage(e, l.t));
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
        closeLabel={l.t('common.close')}
        className="sm:max-w-lg"
      >
        <form
          onSubmit={submit}
          noValidate
          className="flex min-h-0 flex-col gap-5"
        >
          <DialogHeader>
            <DialogTitle>{td('title')}</DialogTitle>
            <DialogDescription>
              {picked ? td('keepHint') : td('pickHint', { days: DAYS })}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {!picked ? (
              <MergePickStep
                candidates={candidates}
                otherId={otherId}
                onPick={setOtherId}
                failed={Boolean(error)}
              />
            ) : plan ? (
              <MergePlanView
                plan={plan}
                chosenName={chosenName}
                onName={setNameFrom}
              />
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            {picked && !givenOther ? (
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setPicked(false)}
              >
                {td('back')}
              </Button>
            ) : (
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={saving}>
                  {l.t('common.cancel')}
                </Button>
              </DialogClose>
            )}
            <Button
              type="submit"
              disabled={saving || !other || Boolean(picked && plan?.blocked)}
            >
              {saving ? td('merging') : picked ? td('confirm') : td('next')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
