import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

/** The questions, in order; each is `support.faq.<key>.{question,answer}`. */
const QUESTIONS = ['access', 'delete', 'banks', 'privacy', 'bug'] as const;

const LINK = 'font-medium text-brand-ink underline-offset-4 hover:underline';

/** Short answers to what people ask most, folded until opened. */
export async function SupportFaq() {
  const t = await getTranslations('support.faq');
  return (
    <section aria-labelledby="support-faq" className="mt-10">
      <h2 id="support-faq" className="text-xl font-semibold text-on-background">
        {t('title')}
      </h2>
      <div className="mt-4 flex flex-col divide-y divide-outline rounded-2xl border border-outline bg-surface/80">
        {QUESTIONS.map((key) => (
          <details key={key} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-medium text-on-background [&::-webkit-details-marker]:hidden">
              {t(`${key}.question`)}
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
              />
            </summary>
            <p className="mt-3 text-base leading-relaxed text-on-surface-variant">
              {t.rich(`${key}.answer`, {
                deleteLink: (chunks) => (
                  <Link href="/privacy#delete" className={LINK}>
                    {chunks}
                  </Link>
                ),
                privacyLink: (chunks) => (
                  <Link href="/privacy" className={LINK}>
                    {chunks}
                  </Link>
                ),
                formLink: (chunks) => (
                  <a href="#support-form" className={LINK}>
                    {chunks}
                  </a>
                ),
              })}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
