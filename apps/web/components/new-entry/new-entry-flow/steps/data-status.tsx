'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';

/** The flow's body while its accounts load, if they fail, or if there are none. */
export function DataStatus({
  status,
  onRetry,
  onDone,
}: {
  status: 'loading' | 'error' | 'noAccounts';
  onRetry: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  if (status === 'loading') {
    return (
      <p className="py-8 text-center text-sm text-on-surface-variant">
        {t('common.loading')}
      </p>
    );
  }
  if (status === 'error') {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <p role="alert" className="text-sm text-expense">
          {t('newEntry.errors.loadFailed')}
        </p>
        <Button type="button" variant="outline" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <p className="text-base font-medium text-on-background">
        {t('newEntry.noAccounts.title')}
      </p>
      <p className="text-sm text-on-surface-variant">
        {t('newEntry.noAccounts.description')}
      </p>
      <Button asChild variant="secondary">
        <Link href="/settings/banks" onClick={onDone}>
          {t('common.connectBank')}
        </Link>
      </Button>
    </div>
  );
}
