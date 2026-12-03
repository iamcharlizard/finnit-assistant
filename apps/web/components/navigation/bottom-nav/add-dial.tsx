'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowLeftRight,
  CircleArrowDown,
  CircleArrowUp,
  CreditCardCheck,
  Plus,
  ScanLine,
  Smartphone,
  type LucideIcon,
} from 'lucide-react';

import { cn } from '@finnit/ui/lib/utils';

import type { NewEntryAction } from '@/components/new-entry/new-entry-flow/types';

import { EASE } from './bar-geometry';

/**
 * The "+" menu: five shortcuts (six with a card) spread over the screen's width in a wide,
 * flat arc above the button. `k` is the horizontal position in steps of
 * `--dial-step` (a share of the screen, capped), `y` the height in px above
 * the button's center; the outer ones sit lower.
 */
const ACTIONS: ReadonlyArray<{
  action: NewEntryAction;
  icon: LucideIcon;
  tone: string;
  k: number;
  y: number;
}> = [
  {
    action: 'expense',
    icon: CircleArrowUp,
    tone: 'text-expense',
    k: -2,
    y: -76,
  },
  {
    action: 'income',
    icon: CircleArrowDown,
    tone: 'text-income',
    k: -1,
    y: -124,
  },
  {
    action: 'transfer',
    icon: ArrowLeftRight,
    tone: 'text-violet-ink',
    k: 0,
    y: -144,
  },
  { action: 'receipt', icon: ScanLine, tone: 'text-brand-ink', k: 1, y: -124 },
  {
    action: 'screenshot',
    icon: Smartphone,
    tone: 'text-brand-ink',
    k: 2,
    y: -76,
  },
  // Only with a credit card registered: above "Transferencia", at the top.
  {
    action: 'cardPayment',
    icon: CreditCardCheck,
    tone: 'text-violet-ink',
    k: 0,
    y: -228,
  },
];

/**
 * The bottom bar's round "+" and the shortcuts it fans out, centered on the
 * bar's top edge. The parent owns `open` (the backdrop and the tabs close it).
 */
export function AddDial({
  open,
  onOpenChange,
  onAdd,
  withCardPayment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (action: NewEntryAction) => void;
  withCardPayment: boolean;
}) {
  const t = useTranslations('nav');
  const tc = useTranslations('common');
  const tn = useTranslations('newEntry');
  const tr = useTranslations('receipts');
  const ts = useTranslations('screenshots');
  const fabRef = React.useRef<HTMLButtonElement>(null);
  const firstActionRef = React.useRef<HTMLButtonElement>(null);
  // Opened with the keyboard: move focus into the menu (not on a tap, where
  // it would only draw a focus ring on the first shortcut).
  const openedByKeyboard = React.useRef(false);
  const menuId = React.useId();
  const actions = withCardPayment
    ? ACTIONS
    : ACTIONS.filter((a) => a.action !== 'cardPayment');

  // Open: focus the first shortcut (keyboard only); Escape closes and
  // returns to the "+".
  React.useEffect(() => {
    if (!open) return;
    if (openedByKeyboard.current) {
      firstActionRef.current?.focus({ preventScroll: true });
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false);
        fabRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  return (
    <div className="absolute top-0 left-1/2">
      <div
        id={menuId}
        role="group"
        aria-label={t('addTransaction')}
        inert={!open}
        // A quarter of the screen per shortcut (less margins), at most
        // 112px: the arc spans the width on phones, stays compact on
        // tablets.
        style={{ '--dial-step': 'min(18vw, 104px)' } as React.CSSProperties}
      >
        {actions.map(({ action, icon: Icon, tone, k, y }, index) => {
          const label =
            action === 'receipt'
              ? tr('scan')
              : action === 'screenshot'
                ? ts('import')
                : tn(action);
          // Out one after another; back in the reverse order.
          const delay = open ? index * 40 : (actions.length - 1 - index) * 25;
          return (
            <button
              key={action}
              ref={index === 0 ? firstActionRef : undefined}
              type="button"
              onClick={() => {
                onOpenChange(false);
                onAdd(action);
              }}
              className={cn(
                'group absolute -mt-7 -ml-14 flex w-28 flex-col items-center gap-1.5 outline-none transition-[transform,opacity] duration-300 motion-reduce:transition-none',
                EASE,
                open ? 'opacity-100' : 'pointer-events-none opacity-0',
              )}
              style={{
                transform: open
                  ? `translate(calc(var(--dial-step) * ${k}), ${y}px) scale(1)`
                  : 'translate(0, 0) scale(0.3)',
                transitionDelay: `${delay}ms`,
              }}
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-surface shadow-elevation ring-1 ring-glass-border transition-transform duration-200 group-active:scale-90 group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50">
                <Icon aria-hidden className={cn('size-7', tone)} />
              </span>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-on-background shadow-sm">
                {label}
              </span>
            </button>
          );
        })}
      </div>

      <button
        ref={fabRef}
        type="button"
        onClick={(event) => {
          // Keyboard presses report detail 0.
          openedByKeyboard.current = event.detail === 0;
          onOpenChange(!open);
        }}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={open ? tc('close') : t('addTransaction')}
        className={cn(
          // Tab-sized: 56px (top = 2 − 28), 76px on tablets (2 − 38).
          'absolute -top-[26px] -left-7 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_2px_8px_rgba(0,0,0,0.16)] outline-none transition-transform duration-200 active:scale-90 focus-visible:ring-[3px] focus-visible:ring-ring/60 motion-reduce:transition-none md:-top-9 md:-left-[38px] md:size-[76px]',
        )}
      >
        <Plus
          aria-hidden
          className={cn(
            'size-7 transition-transform duration-300 motion-reduce:transition-none md:size-8',
            EASE,
            open && 'rotate-[135deg]',
          )}
        />
      </button>
    </div>
  );
}
