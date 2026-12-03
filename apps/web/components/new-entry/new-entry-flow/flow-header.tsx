'use client';

import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { SheetDescription, SheetTitle } from '@finnit/ui/components/ui/sheet';

/** The sheet's title, with "Atrás" when the step allows going back. */
export function FlowHeader({
  title,
  onBack,
  showDescription,
}: {
  title: string;
  /** Null hides the back button. */
  onBack: (() => void) | null;
  /** The description is visible on the kind step only (sr-only otherwise). */
  showDescription: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="flex items-start gap-2 pr-12">
      {onBack ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label={t('newEntry.back')}
          className="-ml-2 shrink-0"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Button>
      ) : null}
      <div className="min-w-0 pt-1.5">
        <SheetTitle>{title}</SheetTitle>
        <SheetDescription className={showDescription ? undefined : 'sr-only'}>
          {t('newEntry.description')}
        </SheetDescription>
      </div>
    </div>
  );
}
