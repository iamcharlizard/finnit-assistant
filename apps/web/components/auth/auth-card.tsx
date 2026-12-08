import type * as React from 'react';

import { GlassCard } from '@finnit/ui/components/ui/glass-card';
import { BodyMd, HeadlineLg } from '@finnit/ui/components/ui/typography';

import { BrandLogo } from '@/components/brand/finnit-brand';

/** Logo, title and description over a card (forgot / reset password). */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="mb-8 flex flex-col items-center">
        <BrandLogo className="mb-8 h-12 w-auto" />
        <HeadlineLg as="h1" className="text-center text-accent-neon">
          {title}
        </HeadlineLg>
        {description ? (
          <BodyMd className="mt-2 text-center text-on-surface-variant">
            {description}
          </BodyMd>
        ) : null}
      </div>
      <GlassCard className="rounded-[28px] p-8 shadow-[0_8px_32px_rgba(0,0,0,0.06)] dark:shadow-[0_8px_40px_rgba(0,0,0,0.5)]">
        {children}
      </GlassCard>
    </>
  );
}
