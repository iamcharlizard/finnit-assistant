import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';

import type { Locale } from '@finnit/core/i18n/locales';
import {
  pendingDeletionLabel,
  type AdminUser,
  type UserStatus,
} from '@/lib/admin/users';

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const t = useTranslations('admin.users.statuses');
  return (
    <Badge variant={status === 'active' ? 'success' : 'expense'}>
      {t(status)}
    </Badge>
  );
}

/** "Borrado pendiente · <fecha>" when they asked to delete their account. */
export function PendingDeletionBadge({
  user,
}: {
  user: Pick<AdminUser, 'deleteAfter'>;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const label = pendingDeletionLabel(user, { locale, t });
  return label ? <Badge variant="expense">{label}</Badge> : null;
}
