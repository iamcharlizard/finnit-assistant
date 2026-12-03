'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Ellipsis } from 'lucide-react';

import { cn } from '@finnit/ui/lib/utils';

import { AddDial } from '@/components/navigation/bottom-nav/add-dial';
import {
  BAR_MASK,
  BAR_STYLE,
  EASE,
  PHONE,
  TABLET,
} from '@/components/navigation/bottom-nav/bar-geometry';
import { MoreSheet } from '@/components/navigation/bottom-nav/more-sheet';
import type { NewEntryAction } from '@/components/new-entry/new-entry-flow/types';
import {
  BOTTOM_NAV_KEYS,
  isBottomNavKey,
  type BottomNavKey,
  type NavEntry,
  type NavSection,
} from '@/lib/nav/sections';

/**
 * A round tab. On phones, icon only (the name is for screen readers); on
 * tablets in portrait (md), a larger circle with the name under the icon.
 */
export const TAB =
  'relative z-10 flex size-14 shrink-0 flex-col items-center justify-center gap-1 rounded-full outline-none transition-[color,transform] duration-200 active:scale-90 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none motion-reduce:active:scale-100 md:size-[76px]';

export const TAB_ICON = 'size-7 md:size-6';
export const TAB_LABEL =
  'sr-only text-[10px] leading-none font-medium whitespace-nowrap md:not-sr-only';

const TAB_POP = 'animate-in zoom-in-75 duration-300 motion-reduce:animate-none';

/**
 * Bottom bar on phones and tablets in portrait (< lg): a floating glass pill
 * with Inicio, Movimientos, Cuentas and "Más" (a sheet with every other
 * section), and a round "+" that sticks out of its middle. A highlight
 * slides under the active tab. The "+" turns into an × and fans out the
 * shortcuts (gasto, ingreso, transferencia, escanear ticket, importar
 * captura and, with a credit card registered, pago a tarjeta), each opening
 * "Nuevo movimiento" on that step.
 */
export function AppBottomNav({
  sections,
  activeHref,
  onAdd,
  withCardPayment = false,
  className,
}: {
  sections: ReadonlyArray<NavSection>;
  activeHref: string | null;
  onAdd: (action: NewEntryAction) => void;
  /** The user has a credit card: "Pago a tarjeta" joins the shortcuts. */
  withCardPayment?: boolean;
  className?: string;
}) {
  const t = useTranslations('nav');
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [dialOpen, setDialOpen] = React.useState(false);

  const entries = sections.flatMap((s) =>
    s.items.map((entry) => ({ entry, section: s })),
  );
  const tabs = BOTTOM_NAV_KEYS.flatMap((key) => {
    const entry = entries.find((e) => e.entry.key === key)?.entry;
    return entry ? [{ ...entry, key }] : [];
  });
  const rest = entries.filter((e) => !isBottomNavKey(e.entry.key));
  const moreActive = rest.some((e) => e.entry.href === activeHref);

  // Five equal slots: two tabs, the "+" (no highlight), a tab and "Más".
  const slots = [tabs[0], tabs[1], null, tabs[2]];
  const tabSlot = slots.findIndex((tab) => tab?.href === activeHref);
  const activeSlot = tabSlot >= 0 ? tabSlot : moreActive ? 4 : -1;

  const tab = (entry: NavEntry & { key: BottomNavKey }) => {
    const isActive = entry.href === activeHref;
    const Icon = entry.icon;
    return (
      <Link
        key={entry.href}
        href={entry.href}
        onClick={() => setDialOpen(false)}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          TAB,
          isActive ? 'text-brand-ink' : 'text-on-surface-variant',
        )}
      >
        {/* Remounts when it becomes active, so the "pop" plays each time. */}
        <Icon
          key={isActive ? 'on' : 'off'}
          aria-hidden
          className={cn(TAB_ICON, isActive && TAB_POP)}
        />
        <span className={TAB_LABEL}>{t(`short.${entry.key}`)}</span>
      </Link>
    );
  };

  return (
    <>
      {/* Behind the bar and the shortcuts: dims the page; a tap closes. */}
      <div
        aria-hidden
        onClick={() => setDialOpen(false)}
        className={cn(
          'fixed inset-0 z-30 bg-black/35 backdrop-blur-[2px] transition-opacity duration-300 motion-reduce:transition-none',
          dialOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
          className,
        )}
      />

      <nav
        aria-label={t('mainNavigation')}
        className={cn(
          'fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto w-fit',
          className,
        )}
      >
        {/*
          As wide as its buttons, with the same 8px padding all round. A
          transparent circle is cut out around the "+" (CSS mask), so a
          curved gap shows the page between them. The mask is drawn 40px
          past the box (`no-clip`) so the bar's shadow isn't cut off.
        */}
        <div
          className={cn(
            'glass relative flex items-center gap-2 rounded-full border border-glass-border bg-glass p-2 shadow-elevation md:gap-4',
            BAR_MASK,
          )}
          style={BAR_STYLE}
        >
          {/* Sliding circle under the active tab. */}
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute top-2 left-2 size-14 translate-x-(--slot-phone) rounded-full bg-primary/15 transition-[translate,opacity] duration-300 motion-reduce:transition-none md:size-[76px] md:translate-x-(--slot-tablet) dark:bg-primary/20',
              EASE,
              activeSlot < 0 && 'opacity-0',
            )}
            style={
              {
                '--slot-phone': `${PHONE.left[Math.max(0, activeSlot)]}px`,
                '--slot-tablet': `${TABLET.left[Math.max(0, activeSlot)]}px`,
              } as React.CSSProperties
            }
          />

          {tabs.slice(0, 2).map(tab)}
          {/* The "+" sits over this slot. */}
          <span aria-hidden className="w-[72px] shrink-0 md:w-[84px]" />
          {tabs.slice(2).map(tab)}
          <button
            type="button"
            onClick={() => {
              setDialOpen(false);
              setMoreOpen(true);
            }}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              TAB,
              moreActive ? 'text-brand-ink' : 'text-on-surface-variant',
            )}
          >
            <Ellipsis
              key={moreActive ? 'on' : 'off'}
              aria-hidden
              className={cn(TAB_ICON, moreActive && TAB_POP)}
            />
            <span className={TAB_LABEL}>{t('more')}</span>
          </button>
        </div>

        {/* The "+" and its shortcuts, centered on the bar's top edge. */}
        <AddDial
          open={dialOpen}
          onOpenChange={setDialOpen}
          onAdd={onAdd}
          withCardPayment={withCardPayment}
        />
      </nav>

      <MoreSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        entries={rest}
        activeHref={activeHref}
      />
    </>
  );
}
