'use client';

import * as React from 'react';

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@finnit/ui/components/ui/tooltip';
import { cn } from '@finnit/ui/lib/utils';

/*
 * Collapsed or expanded is drawn by CSS (the `rail-collapsed:` variant in
 * app/globals.css, from `data-pref`), so the server renders it right. The
 * sidebar shows from lg; below, the bottom bar takes over.
 *
 * Every row keeps the same left padding in both states, so while the width
 * animates the icons stay put and only the labels fade. Collapsed, the inner
 * width is 50px and a 20px icon with 15px of padding sits centered.
 */
export const ROW =
  'flex min-h-11 items-center gap-3 rounded-chip pr-3 pl-[15px] text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50';

export const EASE =
  'ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none';

/** Fades in after the width opens; fades out at once when it closes. */
export const FADE =
  'transition-[opacity,transform] duration-200 delay-100 rail-collapsed:delay-0 rail-collapsed:opacity-0';

/** Active and idle colors of a row. */
export const ROW_ACTIVE = 'bg-primary/15 text-on-background dark:bg-primary/20';
export const ROW_IDLE =
  'text-on-surface-variant hover:bg-accent hover:text-on-background';

/** A label that fades and slides out when the menu collapses. */
export function RowLabel({ children }: { children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'truncate whitespace-nowrap',
        FADE,
        EASE,
        'rail-collapsed:pointer-events-none rail-collapsed:-translate-x-1',
      )}
    >
      {children}
    </span>
  );
}

/** Shows the row's name beside it while the menu is collapsed. */
export function RowTooltip({
  collapsed,
  label,
  children,
}: {
  collapsed: boolean;
  label: string;
  children: React.ReactElement;
}) {
  /*
   * Controlled: Radix keeps a trigger's "open" state even while there is no
   * content (menu expanded), so on collapsing every row hovered or focused
   * meanwhile would pop up at once. It only opens while collapsed, and any
   * open state resets when the menu changes.
   */
  const [state, setState] = React.useState({ open: false, collapsed });
  if (state.collapsed !== collapsed) setState({ open: false, collapsed });
  const open = collapsed && state.collapsed === collapsed && state.open;

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) =>
        setState((s) => ({ ...s, open: collapsed && next }))
      }
    >
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      {collapsed ? (
        <TooltipContent side="right" sideOffset={12}>
          {label}
        </TooltipContent>
      ) : null}
    </Tooltip>
  );
}
