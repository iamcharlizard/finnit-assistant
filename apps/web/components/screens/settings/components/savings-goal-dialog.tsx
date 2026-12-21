'use client';

import * as React from 'react';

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
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import { toast } from '@finnit/ui/components/ui/toaster';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';
import {
  parseSavingsTarget,
  saveSavingsTarget,
  type ApiSavingsGoal,
} from '@finnit/core/savings/goal';

import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** Change the savings goal, or go back to the suggested one. */
export function SavingsGoalDialog({
  goal,
  fieldText,
  onSaved,
  onClose,
}: {
  goal: ApiSavingsGoal;
  fieldText: string;
  onSaved: (goal: ApiSavingsGoal) => void;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const [text, setText] = React.useState(fieldText);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const parsed = parseSavingsTarget(text, t);
  const fieldError = text !== '' && 'error' in parsed ? parsed.error : null;

  async function save(targetPct: number | null) {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSavingsTarget(gql, targetPct);
      toast.success(
        t(
          targetPct === null
            ? 'settings.savingsGoal.cleared'
            : 'settings.savingsGoal.saved',
        ),
      );
      exit.after(onSaved)(saved);
    } catch (e) {
      setError(requestErrorMessage(e, t));
      setSaving(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if ('value' in parsed && parsed.value !== goal.targetPct) {
      void save(parsed.value);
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
        className="sm:max-w-md"
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('settings.savingsGoal.title')}</DialogTitle>
            <DialogDescription>
              {t('settings.savingsGoal.description')}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <NumberInput
              label={t('settings.savingsGoal.field')}
              value={text}
              onValueChange={setText}
              maxDigits={2}
              suffix="%"
              disabled={saving}
              error={fieldError ?? undefined}
            />
            {goal.targetPct !== null && goal.suggestedPct !== null ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="self-start"
                disabled={saving}
                onClick={() => void save(null)}
              >
                {t('settings.savingsGoal.useSuggested')} (
                {t('settings.savingsGoal.pct', {
                  pct: String(goal.suggestedPct),
                })}
                )
              </Button>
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
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={
                saving ||
                !('value' in parsed) ||
                parsed.value === goal.targetPct
              }
            >
              {saving
                ? t('settings.savingsGoal.saving')
                : t('settings.savingsGoal.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
