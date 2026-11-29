import { useTranslations } from 'use-intl';

import { Badge } from '@finnit/ui-native/components/ui/badge';

import { useDisplayPreferences } from '@/lib/preferences/display-preferences';

/**
 * "Conectada" (imported from a bank), "Manual", "Archivada" or "Tu efectivo".
 * "Conectada" / "Manual" only show with "Mostrar modo de sincronización" on.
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
  if (defaultCash) return <Badge variant="muted" label={t('defaultCash')} />;
  if (archived) return <Badge variant="outline" label={t('archived')} />;
  if (!showSyncMode) return null;
  return linked ? <Badge variant="success" label={t('linked')} /> : <Badge variant="muted" label={t('manual')} />;
}

/** The account doesn't add up to the total balance (the user left it out). */
export function ExcludedFromTotalBadge() {
  const t = useTranslations('accounts.inTotal');
  return <Badge variant="outline" label={t('excluded')} />;
}
