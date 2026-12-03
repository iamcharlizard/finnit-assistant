'use client';

import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import { DialogClose, DialogFooter } from '@finnit/ui/components/ui/dialog';

import type { AccountSummary } from '@finnit/core/accounts/view';
import { ArchiveAccountButton } from './archive-account-button';

/**
 * The edit dialog's buttons: archive (or why "Efectivo" can't be) on one
 * side, cancel and save on the other.
 */
export function EditAccountFooter({
  account,
  defaultCash,
  saving,
  onArchived,
  onError,
}: {
  account: AccountSummary;
  defaultCash?: boolean;
  saving: boolean;
  onArchived: (archived: boolean) => void;
  onError: (message: string) => void;
}) {
  const t = useTranslations();
  return (
    <DialogFooter className="sm:justify-between">
      {defaultCash ? (
        <p className="flex items-center gap-1.5 text-xs text-on-surface-variant">
          {t('accounts.editDialog.defaultCashNote')}
        </p>
      ) : (
        <ArchiveAccountButton
          accountId={account.id}
          label={account.label}
          archived={account.archived}
          disabled={saving}
          onDone={onArchived}
          onError={onError}
        />
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <DialogClose asChild>
          <Button type="button" variant="outline" disabled={saving}>
            {t('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="secondary" disabled={saving}>
          {saving
            ? t('accounts.editDialog.saving')
            : t('accounts.editDialog.save')}
        </Button>
      </div>
    </DialogFooter>
  );
}
