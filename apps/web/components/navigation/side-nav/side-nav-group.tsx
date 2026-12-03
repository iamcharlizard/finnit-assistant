'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';
import { cn } from '@finnit/ui/lib/utils';

import type { NavSection } from '@/lib/nav/sections';

import { EASE, ROW, ROW_ACTIVE, ROW_IDLE, RowLabel, RowTooltip } from './row';
import { SideNavLink } from './side-nav-link';

/**
 * A section with several screens: expanded, a row that opens and closes its
 * screens in place; collapsed, an icon with a flyout menu beside the rail.
 */
export function SideNavGroup({
  section,
  activeHref,
  collapsed,
  open,
  onToggle,
}: {
  section: NavSection;
  activeHref: string | null;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('nav');
  const label = t(`sections.${section.key}`);
  const Icon = section.icon ?? section.items[0]!.icon;
  const hasActive = section.items.some((i) => i.href === activeHref);
  const panelId = `nav-group-${section.key}`;

  if (collapsed) {
    // A flyout with the group's screens beside the rail.
    return (
      <DropdownMenu modal={false}>
        <RowTooltip collapsed={collapsed} label={label}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={label}
              className={cn(
                ROW,
                'w-full data-[state=open]:bg-accent',
                hasActive ? ROW_ACTIVE : ROW_IDLE,
              )}
            >
              <Icon
                aria-hidden
                className={cn('size-5 shrink-0', hasActive && 'text-brand-ink')}
              />
            </button>
          </DropdownMenuTrigger>
        </RowTooltip>
        <DropdownMenuContent side="right" align="start" sideOffset={14}>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {section.items.map((entry) => {
            const ItemIcon = entry.icon;
            const isActive = entry.href === activeHref;
            return (
              <DropdownMenuItem key={entry.href} asChild>
                <Link
                  href={entry.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(isActive && 'bg-primary/15 font-medium')}
                >
                  <ItemIcon
                    aria-hidden
                    className={cn(isActive && 'text-brand-ink!')}
                  />
                  {t(`items.${entry.key}`)}
                </Link>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={cn(
          ROW,
          'w-full text-left',
          hasActive && !open ? ROW_ACTIVE : ROW_IDLE,
        )}
      >
        <Icon
          aria-hidden
          className={cn('size-5 shrink-0', hasActive && 'text-brand-ink')}
        />
        <RowLabel>{label}</RowLabel>
        <ChevronDown
          aria-hidden
          className={cn(
            'ml-auto size-4 shrink-0 transition-transform duration-200',
            EASE,
            open && 'rotate-180',
          )}
        />
      </button>
      {/* Height animates through the grid row; closed, it's inert. */}
      <div
        id={panelId}
        role="group"
        aria-label={label}
        inert={!open}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-300',
          EASE,
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="flex min-h-0 flex-col gap-1 overflow-hidden">
          <div className="ml-[24px] flex flex-col gap-1 border-l border-outline/60 pt-1 pl-1.5">
            {section.items.map((entry) => (
              <SideNavLink
                key={entry.href}
                entry={entry}
                label={t(`items.${entry.key}`)}
                active={entry.href === activeHref}
                collapsed={collapsed}
                nested
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
