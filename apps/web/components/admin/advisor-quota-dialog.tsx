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
import { NumberInput } from '@finnit/ui/components/ui/number-input';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { adminErrorMessage } from '@/lib/admin/errors';
import { MAX_ADVISOR_MESSAGES } from '@/lib/admin/global-settings';
import { SET_ADVISOR_QUOTA_MUTATION, type AdminUser } from '@/lib/admin/users';
import { gql } from '@/lib/graphql/client';

const textOf = (value: number | null) => (value === null ? '' : String(value));
/** "" = the default (null); otherwise a whole number in range. */
const valueOf = (text: string) => (text === '' ? null : Number(text));
const valid = (text: string) =>
  text === '' || Number(text) <= MAX_ADVISOR_MESSAGES;

/** "Límites del asesor": a user's own advisor messages per day and month. */
export function AdvisorQuotaDialog({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  onClose: () => void;
  onSaved: (user: AdminUser) => void;
}) {
  const t = useTranslations('admin.users.quota');
  const ta = useTranslations();
  const tf = useTranslations('admin.features.names');
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const [daily, setDaily] = React.useState(textOf(user.advisorDailyMessages));
  const [monthly, setMonthly] = React.useState(
    textOf(user.advisorMonthlyMessages),
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const invalid = t('invalid', { max: String(MAX_ADVISOR_MESSAGES) });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid(daily) || !valid(monthly)) return;
    setSaving(true);
    setError(null);
    try {
      const data = await gql<{ setAdvisorQuota: AdminUser }>(
        SET_ADVISOR_QUOTA_MUTATION,
        { userId: user.id, daily: valueOf(daily), monthly: valueOf(monthly) },
      );
      exit.close(() => {
        onSaved(data.setAdvisorQuota);
        onClose();
      });
    } catch (e) {
      setError(adminErrorMessage(e, ta));
    } finally {
      setSaving(false);
    }
  }

  // Known flags by their label; a key this build doesn't know, as is.
  const flags = user.featureFlags.map((key) =>
    key === 'advisor' ? tf('advisor.label') : key,
  );

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={ta('common.close')}
      >
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>
              {t('description', { name: user.name })}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <NumberInput
              label={t('daily')}
              placeholder={t('placeholder')}
              value={daily}
              onValueChange={setDaily}
              maxDigits={5}
              error={valid(daily) ? undefined : invalid}
            />
            <NumberInput
              label={t('monthly')}
              placeholder={t('placeholder')}
              value={monthly}
              onValueChange={setMonthly}
              maxDigits={5}
              error={valid(monthly) ? undefined : invalid}
            />
            <p className="px-1 text-[13px] text-on-surface-variant">
              {flags.length
                ? t('features', { list: flags.join(', ') })
                : t('noFeatures')}
            </p>
            {error ? (
              <p role="alert" className="text-[13px] text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {ta('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="secondary"
              disabled={saving || !valid(daily) || !valid(monthly)}
            >
              {saving ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
