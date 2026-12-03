'use client';

import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';

import { ShowArchivedToggle } from '@/components/accounts/show-archived-toggle';
import { PageHeader } from '@/components/page-header';

/** "Cuentas y tarjetas" title with the archived toggle and "Agregar". */
export function AccountsHeader({
  count,
  showArchived,
  archivedCount,
  onArchived,
  onAdd,
}: {
  count: number;
  showArchived: boolean;
  archivedCount: number;
  onArchived: (archived: boolean) => void;
  onAdd: () => void;
}) {
  const t = useTranslations();
  return (
    <PageHeader
      title={t('accounts.title')}
      subtitle={t('accounts.count', { count })}
      actions={
        <>
          {archivedCount > 0 ? (
            <ShowArchivedToggle
              checked={showArchived}
              count={archivedCount}
              onChange={onArchived}
            />
          ) : null}
          <Button variant="secondary" onClick={onAdd}>
            <Plus aria-hidden /> {t('accounts.add')}
          </Button>
        </>
      }
    />
  );
}
