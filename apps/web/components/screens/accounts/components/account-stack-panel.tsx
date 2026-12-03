'use client';

import { useTranslations } from 'next-intl';
import { Layers } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

import { AccountCardStack } from '@/components/accounts/account-card-stack';
import type { AccountSummary } from '@finnit/core/accounts/view';

/** The "all accounts" chip over the stack of cards (left column). */
export function AccountStackPanel({
  accounts,
  activeId,
  holderName,
  onSelect,
}: {
  accounts: AccountSummary[];
  /** `null` = all accounts together. */
  activeId: string | null;
  holderName: string;
  onSelect: (id: string | null) => void;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-3 @3xl:sticky @3xl:top-28">
      <Button
        variant="outline"
        size="sm"
        aria-pressed={activeId === null}
        onClick={() => onSelect(null)}
        className={cn(
          'mx-auto self-center @3xl:mx-0 @3xl:self-start',
          activeId === null &&
            'border-brand bg-brand/10 text-brand-ink hover:bg-brand/15',
        )}
      >
        <Layers aria-hidden /> {t('accounts.overview.chip')}
      </Button>
      <AccountCardStack
        accounts={accounts}
        activeId={activeId}
        holderName={holderName}
        label={t('accounts.stackLabel')}
        onSelect={onSelect}
      />
    </div>
  );
}
