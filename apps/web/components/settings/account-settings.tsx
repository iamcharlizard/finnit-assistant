'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ChevronRight,
  FileText,
  LifeBuoy,
  Trash2,
  UserRound,
} from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';
import { SettingsSection } from '@finnit/ui/components/settings/settings-section';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@finnit/ui/components/ui/alert-dialog';

import { deleteAccount } from '@/app/login/actions';
import { useSessionUser } from '@/components/session-provider';
import { SignInMethodRows } from '@/components/settings/sign-in-methods';
import { ACCOUNT_DELETION_GRACE_DAYS } from '@/lib/auth/account-deletion';

const ROW_LINK =
  'rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

/**
 * Ajustes → Cuenta: how the account signs in (password, Google), the
 * privacy notice, help and support (/support) and
 * "Eliminar mi cuenta". The master
 * admin can't delete their account (recovery is the create-master command).
 */
export function AccountSettings() {
  const user = useSessionUser();
  const t = useTranslations('settings.account');
  const tc = useTranslations('common');
  const [confirming, setConfirming] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [deleting, startDeleting] = React.useTransition();
  const days = ACCOUNT_DELETION_GRACE_DAYS;

  function confirmDeletion() {
    setFailed(false);
    startDeleting(async () => {
      // On success the action clears the session and goes to /login.
      const result = await deleteAccount();
      if (result?.error) setFailed(true);
    });
  }

  return (
    <SettingsSection title={t('section')} icon={UserRound} iconColor="#6c72cb">
      <SignInMethodRows />
      <Link href="/privacy" className={ROW_LINK}>
        <SettingRow
          label={t('privacyPolicy.label')}
          description={t('privacyPolicy.description')}
          icon={FileText}
        >
          <ChevronRight
            aria-hidden
            className="size-4 text-on-surface-variant"
          />
        </SettingRow>
      </Link>
      <Link href="/support" className={ROW_LINK}>
        <SettingRow
          label={t('support.label')}
          description={t('support.description')}
          icon={LifeBuoy}
        >
          <ChevronRight
            aria-hidden
            className="size-4 text-on-surface-variant"
          />
        </SettingRow>
      </Link>
      {user.isMaster ? null : (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setConfirming(true);
          }}
          className={`${ROW_LINK} text-left [&_label]:cursor-pointer [&_label]:text-expense [&_svg]:text-expense`}
        >
          <SettingRow
            label={t('delete.label')}
            description={t('delete.description', { days })}
            icon={Trash2}
          />
        </button>
      )}

      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!deleting) setConfirming(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('delete.confirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('delete.confirmMessage', { days })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {failed ? (
            <p role="alert" className="text-[13px] text-expense">
              {t('delete.error')}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              {tc('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              destructive
              disabled={deleting}
              onClick={(event) => {
                // Stay open while the request runs (and to show an error).
                event.preventDefault();
                confirmDeletion();
              }}
            >
              {deleting ? t('delete.deleting') : t('delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
