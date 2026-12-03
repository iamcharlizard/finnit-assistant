'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';

import { TooltipProvider } from '@finnit/ui/components/ui/tooltip';
import { cn } from '@finnit/ui/lib/utils';

import { BrandMark, BrandWordmark } from '@/components/brand/finnit-brand';
import { withLayoutTransition } from '@/components/navigation/layout-transition';
import {
  EASE,
  FADE,
  RowLabel,
  RowTooltip,
} from '@/components/navigation/side-nav/row';
import { SideNavGroup } from '@/components/navigation/side-nav/side-nav-group';
import { SideNavLink } from '@/components/navigation/side-nav/side-nav-link';
import { isEditable } from '@/components/navigation/use-sidebar-state';
import {
  isNavGroup,
  type NavSection,
  type NavSectionKey,
} from '@/lib/nav/sections';

export const SIDEBAR_ID = 'app-sidebar';

/**
 * Sidebar from lg up: a floating glass rail. A one-screen section is a plain
 * link named after the section; a bigger one is a group that opens and
 * closes in place (a flyout menu when the rail is collapsed). The profile
 * menu sits at the bottom. Collapsed it shows icons with tooltips; ⌘B /
 * Ctrl+B toggles it.
 */
export function AppSideNav({
  sections,
  activeHref,
  onAddClick,
  collapsed: preferCollapsed,
  onToggle,
  openGroups,
  onToggleGroup,
  footer,
  className,
}: {
  sections: ReadonlyArray<NavSection>;
  activeHref: string | null;
  /** "Nuevo movimiento"; without it (admins) the button is not shown. */
  onAddClick?: () => void;
  /** The user's choice from lg up. */
  collapsed: boolean;
  onToggle: () => void;
  /** Groups shown open (expanded rail). */
  openGroups: ReadonlySet<NavSectionKey>;
  onToggleGroup: (key: NavSectionKey) => void;
  /** Pinned under the menu (the profile). */
  footer?: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations('nav');
  const collapsed = preferCollapsed;

  // Animated reflow (e.g. the dashboard gains a column).
  const toggle = React.useCallback(
    () => withLayoutTransition(onToggle),
    [onToggle],
  );

  // ⌘B / Ctrl+B, only while the sidebar is shown (lg and up).
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== 'b' ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        isEditable(event.target) ||
        !window.matchMedia('(min-width: 64rem)').matches
      ) {
        return;
      }
      event.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  /*
   * The toggle lives in the brand row. Expanded, it sits after the title;
   * collapsed there is only room for the logo, so a button over the logo
   * expands the menu (it shows the "open" icon on hover/focus). With the
   * keyboard, focus moves to whichever button replaces the one pressed.
   */
  const expandRef = React.useRef<HTMLButtonElement>(null);
  const collapseRef = React.useRef<HTMLButtonElement>(null);
  const toggleFocus = React.useRef(false);
  React.useEffect(() => {
    if (!toggleFocus.current) return;
    toggleFocus.current = false;
    (collapsed ? expandRef : collapseRef).current?.focus();
  }, [collapsed]);
  const handleToggle = (event: React.MouseEvent) => {
    // Keyboard presses report detail 0; a mouse click keeps focus where it
    // lands, so the new button's tooltip doesn't pop up under the pointer.
    toggleFocus.current = event.detail === 0;
    toggle();
  };
  const toggleProps = {
    type: 'button' as const,
    onClick: handleToggle,
    'aria-expanded': !collapsed,
    'aria-controls': SIDEBAR_ID,
    'aria-keyshortcuts': 'Meta+B Control+B',
  };

  return (
    <TooltipProvider delayDuration={100}>
      {/* Takes the rail's width in the page. */}
      <div
        data-pref={preferCollapsed ? 'collapsed' : 'expanded'}
        className={cn(
          'relative w-64 transition-[width] duration-300 rail-collapsed:w-[76px]',
          EASE,
          className,
        )}
      >
        <aside
          id={SIDEBAR_ID}
          className={cn(
            '[view-transition-name:app-sidebar]',
            // Collapsed, a 38px radius makes both ends fully round (76px wide),
            // like the header and the bottom bar; the logo sits centered in
            // the top curve. A number, not rounded-full, so it animates.
            'glass absolute inset-y-0 left-0 z-40 flex w-64 flex-col gap-5 overflow-hidden rounded-card border border-glass-border bg-glass px-3 py-4 shadow-elevation transition-[width,border-radius] duration-300 rail-collapsed:w-[76px] rail-collapsed:rounded-[38px]',
            EASE,
          )}
        >
          <div className="group/brand relative flex items-center gap-3 px-[5px]">
            {/* Hidden while the expand button shows over it (hover or focus). */}
            <span className="flex size-10 shrink-0 items-center justify-center transition-opacity duration-150 group-has-[[data-expand]:hover]/brand:opacity-0 group-has-[[data-expand]:focus-visible]/brand:opacity-0">
              <BrandMark className="h-[35px] w-10" priority />
            </span>
            {/* Collapsed: the logo expands the menu. */}
            <RowTooltip collapsed={collapsed} label={t('expand')}>
              <button
                ref={expandRef}
                {...toggleProps}
                aria-label={t('expand')}
                data-expand
                className="invisible absolute -top-1 left-px flex size-12 items-center justify-center rounded-full bg-accent text-on-background opacity-0 outline-none transition-opacity duration-150 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 rail-collapsed:visible"
              >
                <PanelLeftOpen aria-hidden className="size-6" />
              </button>
            </RowTooltip>
            <span className={cn('flex shrink-0 items-center', FADE, EASE)}>
              <BrandWordmark className="h-6 w-auto" priority />
            </span>
            <button
              ref={collapseRef}
              {...toggleProps}
              aria-label={t('collapse')}
              title={t('collapse')}
              className={cn(
                'ml-auto flex size-9 shrink-0 items-center justify-center rounded-full text-on-surface-variant outline-none hover:bg-accent hover:text-on-background focus-visible:ring-[3px] focus-visible:ring-ring/50 rail-collapsed:invisible',
                FADE,
                EASE,
              )}
            >
              <PanelLeftClose aria-hidden className="size-5" />
            </button>
          </div>

          {onAddClick ? (
            <RowTooltip collapsed={collapsed} label={t('newTransaction')}>
              <button
                type="button"
                onClick={onAddClick}
                className={cn(
                  // A 44px circle collapsed, a pill expanded. The 3px margin and
                  // 12px padding keep the icon where the other rows have theirs.
                  'ml-[3px] flex h-11 w-[calc(100%-3px)] shrink-0 items-center gap-2 overflow-hidden rounded-full bg-primary pr-4 pl-3 text-sm font-medium text-primary-foreground outline-none transition-[width,opacity] duration-300 hover:opacity-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 rail-collapsed:w-11 rail-collapsed:pr-0',
                  EASE,
                )}
              >
                <Plus aria-hidden className="size-5 shrink-0" />
                <RowLabel>{t('newTransaction')}</RowLabel>
              </button>
            </RowTooltip>
          ) : null}

          <nav
            aria-label={t('mainNavigation')}
            className="-mx-3 flex flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-3 [scrollbar-width:none]"
          >
            {sections.map((section) => {
              const [only] = section.items;
              if (!isNavGroup(section) && only) {
                return (
                  <SideNavLink
                    key={only.href}
                    entry={only}
                    label={t(`sections.${section.key}`)}
                    active={only.href === activeHref}
                    collapsed={collapsed}
                  />
                );
              }
              return (
                <SideNavGroup
                  key={section.key}
                  section={section}
                  activeHref={activeHref}
                  collapsed={collapsed}
                  open={openGroups.has(section.key)}
                  onToggle={() => onToggleGroup(section.key)}
                />
              );
            })}
          </nav>
          {footer ? (
            <div className="-mx-1 shrink-0 border-t border-outline/60 px-1 pt-3">
              {footer}
            </div>
          ) : null}
        </aside>
      </div>
    </TooltipProvider>
  );
}
