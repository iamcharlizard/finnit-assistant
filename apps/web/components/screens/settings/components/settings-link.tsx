import Link from 'next/link';
import { ChevronRight, type LucideIcon } from 'lucide-react';

import { SettingRow } from '@finnit/ui/components/settings/setting-row';

/** A settings row that opens another screen. */
export function SettingsLink({
  href,
  label,
  description,
  icon,
}: {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <SettingRow label={label} description={description} icon={icon}>
        <ChevronRight aria-hidden className="size-4 text-on-surface-variant" />
      </SettingRow>
    </Link>
  );
}
