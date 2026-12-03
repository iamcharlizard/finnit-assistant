import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { LandingFooter } from '@/components/landing/landing-footer';
import { LandingHeader } from '@/components/landing/landing-header';
import { SupportFaq } from '@/components/support/support-faq';
import { SupportForm } from '@/components/support/support-form';
import { ACCESS_COOKIE } from '@/lib/auth/cookies';
import { getCurrentUser } from '@/lib/auth/session';
import { siteUrl } from '@/lib/landing/site-url';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('support');
  return {
    metadataBase: siteUrl(),
    title: `${t('title')} · Finnit`,
    description: t('description'),
    alternates: { canonical: '/support' },
    robots: { index: true, follow: true },
  };
}

/**
 * Public help and support page: a short FAQ and a contact form that admins
 * follow in /admin/support. Linked from the landing's footer, both apps'
 * settings and App Store Connect (Support URL), so it must stay reachable
 * without a session (lib/auth/route-access.ts).
 */
export default async function SupportPage() {
  const [t, store] = await Promise.all([getTranslations('support'), cookies()]);
  const signedIn = store.has(ACCESS_COOKIE);
  const user = signedIn ? await getCurrentUser() : null;
  return (
    <div className="landing @container relative min-h-dvh overflow-x-clip">
      <LandingHeader signedIn={signedIn} />
      <main className="px-6 pt-12 pb-16">
        <article className="mx-auto max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight text-on-background @2xl:text-4xl">
            {t('title')}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-on-background">
            {t('intro')}
          </p>
          <SupportFaq />
          <section
            id="support-form"
            aria-labelledby="support-form-title"
            className="mt-12 scroll-mt-24"
          >
            <h2
              id="support-form-title"
              className="text-xl font-semibold text-on-background"
            >
              {t('form.title')}
            </h2>
            <p className="mt-2 mb-6 text-base leading-relaxed text-on-surface-variant">
              {t('form.description')}
            </p>
            <SupportForm
              defaultName={user?.name ?? ''}
              defaultEmail={user?.email ?? ''}
            />
          </section>
        </article>
      </main>
      <LandingFooter />
    </div>
  );
}
