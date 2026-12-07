'use client';

import * as React from 'react';
import Link from 'next/link';
import { Check, ShieldCheck, X } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { toast } from '@finnit/ui/components/ui/toaster';

import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { useLocalizer } from '@/lib/i18n/client';
import { acceptAdvisorConsent } from '@finnit/core/advisor/api';
import { consentView } from '@finnit/core/advisor/consent';
import type { AdvisorStatus } from '@finnit/core/advisor/request';

/**
 * Before the first message: what is sent to the AI provider and what never
 * is, that Finnit computes the numbers, and the disclaimer. "Aceptar"
 * stores the consent; "Ahora no" goes back to Inicio.
 */
export function ConsentScreen({
  onAccepted,
}: {
  onAccepted: (status: AdvisorStatus) => void;
}) {
  const localizer = useLocalizer();
  const view = consentView(localizer);
  const [saving, setSaving] = React.useState(false);

  async function accept() {
    setSaving(true);
    try {
      onAccepted(await acceptAdvisorConsent(gql));
    } catch (error) {
      toast.error(requestErrorMessage(error, localizer.t));
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="advisor-consent-title"
      className="mx-auto flex w-full max-w-2xl flex-col gap-5 rounded-card border border-outline bg-surface p-5 @2xl:p-8"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-income/10 text-income">
          <ShieldCheck aria-hidden className="size-5" />
        </span>
        <h2
          id="advisor-consent-title"
          className="text-lg font-bold text-on-background"
        >
          {view.title}
        </h2>
      </div>
      <p className="text-sm text-on-surface-variant">{view.intro}</p>
      <div className="grid gap-4 @2xl:grid-cols-2">
        <ConsentList title={view.sendsTitle} items={view.sends} sent />
        <ConsentList title={view.neverTitle} items={view.neverSends} />
      </div>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-on-background">
        {view.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p className="text-xs font-medium text-on-surface-variant">
        {view.disclaimer}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" asChild>
          <Link href="/dashboard">{view.decline}</Link>
        </Button>
        <Button onClick={() => void accept()} disabled={saving}>
          {view.accept}
        </Button>
      </div>
    </section>
  );
}

function ConsentList({
  title,
  items,
  sent = false,
}: {
  title: string;
  items: string[];
  sent?: boolean;
}) {
  const Icon = sent ? Check : X;
  return (
    <div className="flex flex-col gap-2 rounded-input border border-outline p-3">
      <h3 className="text-sm font-bold text-on-background">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item} className="flex gap-2 text-[13px] text-on-background">
            <Icon
              aria-hidden
              className={
                sent
                  ? 'mt-0.5 size-4 shrink-0 text-income'
                  : 'mt-0.5 size-4 shrink-0 text-expense'
              }
            />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
