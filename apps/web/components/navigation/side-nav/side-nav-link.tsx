'use client';

import Link from 'next/link';

import { cn } from '@finnit/ui/lib/utils';

import type { NavEntry } from '@/lib/nav/sections';

import { ROW, ROW_ACTIVE, ROW_IDLE, RowLabel, RowTooltip } from './row';

/** One screen in the sidebar; `nested` for a screen inside an open group. */
export function SideNavLink({
  entry,
  label,
  active,
  collapsed,
  nested = false,
}: {
  entry: NavEntry;
  label: string;
  active: boolean;
  collapsed: boolean;
  nested?: boolean;
}) {
  const Icon = entry.icon;
  return (
    <RowTooltip collapsed={collapsed} label={label}>
      <Link
        href={entry.href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          ROW,
          nested && 'min-h-10 pl-3',
          active ? ROW_ACTIVE : ROW_IDLE,
        )}
      >
        <Icon
          aria-hidden
          className={cn(
            'shrink-0',
            nested ? 'size-[18px]' : 'size-5',
            active && 'text-brand-ink',
          )}
        />
        <RowLabel>{label}</RowLabel>
      </Link>
    </RowTooltip>
  );
}
