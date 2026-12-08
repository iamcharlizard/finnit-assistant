'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff, Lock } from 'lucide-react';

import {
  RESET_PASSWORD_LIMITS,
  isLinkError,
} from '@finnit/core/account/password-reset';
import { Button } from '@finnit/ui/components/ui/button';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';

import {
  resetPassword,
  type ResetPasswordState,
} from '@/app/reset-password/actions';

/**
 * New password + repeat for an emailed link. A missing, used or expired
 * link offers to ask for a new one; success goes to /login (server action).
 */
export function ResetPasswordForm({ token }: { token: string | null }) {
  const t = useTranslations('login.reset');
  const [state, formAction, saving] = React.useActionState<
    ResetPasswordState,
    FormData
  >(resetPassword, token ? {} : { error: 'missingToken' });
  const [show, setShow] = React.useState(false);
  const error = state.error;

  if (error && isLinkError(error)) {
    return (
      <div className="flex flex-col gap-5 text-center">
        <p role="alert" className="text-sm text-on-background">
          {t(`errors.${error}`)}
        </p>
        <Button variant="secondary" className="w-full rounded-[14px]" asChild>
          <Link href="/forgot-password">{t('askAgain')}</Link>
        </Button>
      </div>
    );
  }

  const fieldError = error ? t(`errors.${error}`) : undefined;
  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="token" value={token ?? ''} />
      {/* Lets password managers save the new password for the right account. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        hidden
        readOnly
      />
      <InputWithIcon
        label={t('newPassword')}
        iconLeft={Lock}
        iconRight={show ? EyeOff : Eye}
        onIconRightClick={() => setShow((v) => !v)}
        name="password"
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        minLength={RESET_PASSWORD_LIMITS.min}
        maxLength={RESET_PASSWORD_LIMITS.max}
        autoFocus
        required
      />
      <InputWithIcon
        label={t('confirm')}
        iconLeft={Lock}
        name="confirm"
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        maxLength={RESET_PASSWORD_LIMITS.max}
        required
      />
      <p className="px-1 text-xs text-on-surface-variant">
        {t('hint', RESET_PASSWORD_LIMITS)}
      </p>
      {fieldError ? (
        <p
          role="alert"
          aria-live="polite"
          className="px-1 text-[13px] text-expense"
        >
          {fieldError}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="secondary"
        size="lg"
        disabled={saving}
        className="w-full rounded-[14px]"
      >
        {saving ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
