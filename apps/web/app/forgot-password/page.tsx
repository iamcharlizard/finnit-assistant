import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { AuthCard } from '@/components/auth/auth-card';
import { AuthPageShell } from '@/components/auth/auth-page-shell';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('login.forgot');
  return { title: t('title'), robots: { index: false } };
}

/** "¿Olvidaste tu contraseña?" (public): emails a reset link. */
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const { email } = await searchParams;
  const t = await getTranslations('login.forgot');
  return (
    <AuthPageShell>
      <AuthCard title={t('title')} description={t('description')}>
        <ForgotPasswordForm
          email={typeof email === 'string' ? email : undefined}
        />
      </AuthCard>
    </AuthPageShell>
  );
}
