'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

/** A labelled code block with a copy button. */
export function CodeExample({ label, code }: { label: string; code: string }) {
  const t = useTranslations('developers.usage');
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Nothing to do: the code can still be selected by hand.
    }
  }
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <figcaption className="flex items-center justify-between gap-2 px-1 text-sm text-on-background">
        {label}
        <Button type="button" variant="ghost" size="sm" onClick={copy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? t('copied') : t('copy')}
        </Button>
      </figcaption>
      <pre className="overflow-x-auto rounded-xl border border-outline bg-surface p-3 font-mono text-xs text-on-background">
        <code>{code}</code>
      </pre>
    </figure>
  );
}
