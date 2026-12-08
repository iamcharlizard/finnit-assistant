import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { resetTokenOf } from '@finnit/core/account/password-reset';

import { AuthCard } from '@/components/auth/auth-card';
import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('login.reset');
  // The URL carries a token: never index it nor send it as a referrer.
  return {
    title: t('title'),
    robots: { index: false },
    referrer: 'no-referrer',
  };
}

/**
 * The emailed link (public): `?token=` → new password. On a phone with the
 * app installed, the link opens the app instead (universal links).
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const t = await getTranslations('login.reset');
  return (
    <AuthPageShell>
      <AuthCard title={t('title')} description={t('description')}>
        <ResetPasswordForm token={resetTokenOf(token)} />
      </AuthCard>
    </AuthPageShell>
  );
}
