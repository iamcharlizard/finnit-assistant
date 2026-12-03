import { useTranslations } from 'next-intl';

import { Badge } from '@finnit/ui/components/ui/badge';

import type { SupportStatus } from '@/lib/admin/support';

const VARIANT = {
  new: 'highlight',
  in_progress: 'brand',
  resolved: 'success',
} as const satisfies Record<SupportStatus, string>;

/** Nueva / En curso / Resuelta. */
export function SupportStatusBadge({ status }: { status: SupportStatus }) {
  const t = useTranslations('admin.support.statuses');
  return <Badge variant={VARIANT[status]}>{t(status)}</Badge>;
}
