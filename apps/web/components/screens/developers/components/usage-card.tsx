'use client';

import { useTranslations } from 'next-intl';
import { BookOpen, ExternalLink, Terminal } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@finnit/ui/components/ui/card';

import { usageExamples } from '@finnit/core/developers/view';

import { CodeExample } from './code-example';

/** A short REST reference: curl for /v1/me and the test pushes, and the full docs. */
export function UsageCard({ apiUrl }: { apiUrl: string }) {
  const t = useTranslations('developers.usage');
  const examples = usageExamples(apiUrl);
  return (
    <Card>
      <CardHeader className="flex-col">
        <CardTitle className="flex items-center gap-2">
          <Terminal aria-hidden className="size-5 text-highlight" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <div className="grid gap-4 @4xl:grid-cols-2">
        <CodeExample label={t('me')} code={examples.me} />
        <CodeExample label={t('pushAll')} code={examples.pushAll} />
        <CodeExample label={t('pushOne')} code={examples.pushOne} />
      </div>
      <div className="flex flex-col gap-1">
        <Button asChild variant="outline" className="w-fit">
          <a href={examples.docsUrl} target="_blank" rel="noreferrer">
            <BookOpen className="size-4" /> {t('docs')}
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </Button>
        <p className="px-1 text-xs text-on-surface-variant">{t('docsHint')}</p>
      </div>
    </Card>
  );
}
