import { useTranslations } from 'next-intl';
import { Archive, CircleSlash, Link2, PencilLine, Wallet } from 'lucide-react';

import { Badge } from '@finnit/ui/components/ui/badge';

import { useDisplayPreferences } from '@/components/preferences/display-preferences';

/**
 * "Conectada" (imported from a bank), "Manual", "Archivada" or "Tu efectivo"
 * (the cash account every user has). "Conectada" / "Manual" only show with
 * "Mostrar modo de sincronización" on.
 */
export function AccountStatusBadge({
  linked,
  archived,
  defaultCash,
}: {
  linked: boolean;
  archived?: boolean;
  defaultCash?: boolean;
}) {
  const t = useTranslations('accounts.status');
  const { showSyncMode } = useDisplayPreferences();
  if (defaultCash) {
    return (
      <Badge variant="muted">
        <Wallet aria-hidden /> {t('defaultCash')}
      </Badge>
    );
  }
  if (archived) {
    return (
      <Badge variant="outline">
        <Archive aria-hidden /> {t('archived')}
      </Badge>
    );
  }
  if (!showSyncMode) return null;
  return linked ? (
    <Badge variant="success">
      <Link2 aria-hidden /> {t('linked')}
    </Badge>
  ) : (
    <Badge variant="muted">
      <PencilLine aria-hidden /> {t('manual')}
    </Badge>
  );
}

/** The account doesn't add up to the total balance (the user left it out). */
export function ExcludedFromTotalBadge() {
  const t = useTranslations('accounts.inTotal');
  return (
    <Badge variant="outline">
      <CircleSlash aria-hidden /> {t('excluded')}
    </Badge>
  );
}
