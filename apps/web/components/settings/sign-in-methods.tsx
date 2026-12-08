'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChevronRight, KeyRound, Link2 } from 'lucide-react';

import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  signInMethodErrorKey,
  unlinkGoogle,
} from '@finnit/core/account/sign-in-methods';
import { SettingRow } from '@finnit/ui/components/settings/setting-row';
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
import { Button } from '@finnit/ui/components/ui/button';
import { toast } from '@finnit/ui/components/ui/toaster';

import { useSessionUser } from '@/components/session-provider';
import { PasswordDialog } from '@/components/settings/password-dialog';
import { useGoogleLinkNotice } from '@/components/settings/use-google-link-notice';
import { gql } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';

/** Starts Google's OAuth in link mode (a plain navigation: it leaves the site). */
const GOOGLE_LINK_HREF = '/api/auth/google?intent=link';

const ROW_LINK =
  'rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

/**
 * Ajustes → Cuenta: how the account signs in. "Contraseña" creates or
 * changes the password; "Conectar cuenta de Google" links one (OAuth in
 * link mode) or unlinks it. Hidden while the API doesn't report the
 * methods (`hasPassword` undefined). Admins get them too: the master signs
 * in with Google and needs a password for the API docs.
 */
export function SignInMethodRows() {
  const user = useSessionUser();
  useGoogleLinkNotice();
  if (user.hasPassword === undefined) return null;
  return (
    <>
      <PasswordRow hasPassword={user.hasPassword} />
      <GoogleRow linked={user.hasGoogle === true} />
    </>
  );
}

function PasswordRow({ hasPassword }: { hasPassword: boolean }) {
  const t = useTranslations('settings.account.password');
  const [editing, setEditing] = React.useState(false);
  return (
    <SettingRow
      label={t('label')}
      description={t(hasPassword ? 'set' : 'none')}
      icon={KeyRound}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        onClick={() => setEditing(true)}
      >
        {t(hasPassword ? 'change' : 'create')}
      </Button>
      {editing ? (
        <PasswordDialog
          hasPassword={hasPassword}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </SettingRow>
  );
}

function GoogleRow({ linked }: { linked: boolean }) {
  const t = useTranslations('settings.account.google');
  const tc = useTranslations('common');
  const { t: tr } = useLocalizer();
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [unlinking, startUnlinking] = React.useTransition();

  function confirmUnlink() {
    setError(null);
    startUnlinking(async () => {
      try {
        await unlinkGoogle(gql);
        toast.success(t('unlinked_toast'));
        setConfirming(false);
        router.refresh();
      } catch (e) {
        setError(
          tr(signInMethodErrorKey(e), {
            min: PASSWORD_MIN_LENGTH,
            max: PASSWORD_MAX_LENGTH,
          }),
        );
      }
    });
  }

  if (!linked) {
    // A full navigation (not next/link): the route redirects to Google.
    return (
      <a href={GOOGLE_LINK_HREF} className={ROW_LINK}>
        <SettingRow
          label={t('label')}
          description={t('notLinked')}
          icon={Link2}
        >
          <ChevronRight
            aria-hidden
            className="size-4 text-on-surface-variant"
          />
        </SettingRow>
      </a>
    );
  }

  return (
    <SettingRow label={t('label')} description={t('linked')} icon={Link2}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0"
        onClick={() => {
          setError(null);
          setConfirming(true);
        }}
      >
        {t('unlink')}
      </Button>

      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!unlinking) setConfirming(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('unlinkTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('unlinkMessage')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <p role="alert" className="text-[13px] text-expense">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinking}>
              {tc('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              destructive
              disabled={unlinking}
              onClick={(event) => {
                // Stay open while the request runs (and to show an error).
                event.preventDefault();
                confirmUnlink();
              }}
            >
              {t('unlink')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingRow>
  );
}
