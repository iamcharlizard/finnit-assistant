import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getLocale } from 'next-intl/server';

import { isLocale } from '@finnit/core/i18n/locales';

import { LandingFooter } from '@/components/landing/landing-footer';
import { LandingHeader } from '@/components/landing/landing-header';
import { ACCESS_COOKIE } from '@/lib/auth/cookies';
import { siteUrl } from '@/lib/landing/site-url';
import {
  PRIVACY_CONTACT_EMAIL,
  privacyPolicy,
} from '@/lib/legal/privacy-policy';

async function policy() {
  const locale = await getLocale();
  return privacyPolicy(isLocale(locale) ? locale : 'es');
}

export async function generateMetadata(): Promise<Metadata> {
  const { title, description } = await policy();
  return {
    metadataBase: siteUrl(),
    title: `${title} · Finnit`,
    description,
    alternates: { canonical: '/privacy' },
    robots: { index: true, follow: true },
  };
}

/**
 * Public privacy notice (aviso de privacidad). Linked from the landing's
 * footer, the mobile app's settings and App Store Connect, so it must stay
 * reachable without a session (lib/auth/route-access.ts).
 */
export default async function PrivacyPage() {
  const [doc, store] = await Promise.all([policy(), cookies()]);
  const signedIn = store.has(ACCESS_COOKIE);
  return (
    <div className="landing @container relative min-h-dvh overflow-x-clip">
      <LandingHeader signedIn={signedIn} />
      <main className="px-6 pt-12 pb-16">
        <article className="mx-auto max-w-3xl">
          <h1 className="text-3xl font-bold tracking-tight text-on-background @2xl:text-4xl">
            {doc.title}
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant">{doc.updated}</p>
          <p className="mt-6 text-base leading-relaxed text-on-background">
            {doc.intro}
          </p>
          <nav aria-label={doc.title} className="mt-8">
            <ol className="flex flex-col gap-1 text-sm">
              {doc.sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="text-brand-ink underline-offset-4 hover:underline"
                  >
                    {section.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          {doc.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="mt-10 scroll-mt-24"
            >
              <h2 className="text-xl font-semibold text-on-background">
                {section.title}
              </h2>
              {section.body.map((block, index) =>
                Array.isArray(block) ? (
                  <ul
                    key={index}
                    className="mt-3 list-disc space-y-2 pl-6 text-base leading-relaxed text-on-background"
                  >
                    {block.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p
                    key={index}
                    className="mt-3 text-base leading-relaxed text-on-background"
                  >
                    {block}
                  </p>
                ),
              )}
            </section>
          ))}
          <p className="mt-12 text-sm text-on-surface-variant">
            <a
              href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
              className="font-medium text-brand-ink underline-offset-4 hover:underline"
            >
              {PRIVACY_CONTACT_EMAIL}
            </a>
          </p>
        </article>
      </main>
      <LandingFooter />
    </div>
  );
}
