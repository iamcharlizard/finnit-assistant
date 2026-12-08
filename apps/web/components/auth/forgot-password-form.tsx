'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { AtSign, MailCheck } from 'lucide-react';

import { PASSWORD_RESET_LINK_MINUTES } from '@finnit/core/account/password-reset';
import { Button } from '@finnit/ui/components/ui/button';
import { InputWithIcon } from '@finnit/ui/components/ui/input-with-icon';

import {
  requestPasswordReset,
  type ForgotPasswordState,
} from '@/app/forgot-password/actions';

/** Asks for the email; the answer is the same whether it is registered or not. */
export function ForgotPasswordForm({ email }: { email?: string }) {
  const t = useTranslations('login');
  const [state, formAction, sending] = React.useActionState<
    ForgotPasswordState,
    FormData
  >(requestPasswordReset, { email });

  if (state.sent) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <MailCheck aria-hidden className="size-10 text-accent-neon" />
        <p className="text-lg font-semibold text-on-background">
          {t('forgot.sentTitle')}
        </p>
        <p role="status" className="text-sm text-on-surface-variant">
          {t('forgot.sent', { minutes: PASSWORD_RESET_LINK_MINUTES })}
        </p>
        <Button
          variant="outline"
          className="mt-2 w-full rounded-[14px]"
          asChild
        >
          <Link href="/login">{t('forgot.backToLogin')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      <InputWithIcon
        label={t('email')}
        iconLeft={AtSign}
        name="email"
        type="email"
        autoComplete="email"
        placeholder={t('emailPlaceholder')}
        defaultValue={state.email}
        error={state.error ? t(`forgot.errors.${state.error}`) : undefined}
        autoFocus
        required
      />
      <Button
        type="submit"
        variant="secondary"
        size="lg"
        disabled={sending}
        className="w-full rounded-[14px]"
      >
        {sending ? t('forgot.submitting') : t('forgot.submit')}
      </Button>
      <Link
        href="/login"
        className="flex min-h-11 items-center justify-center text-sm font-medium text-accent-neon hover:underline"
      >
        {t('forgot.backToLogin')}
      </Link>
    </form>
  );
}
