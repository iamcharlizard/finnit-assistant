'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CheckCheck, MoreHorizontal, PencilLine } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';
import { cn } from '@finnit/ui/lib/utils';

import type { DetailAction } from '../types';

/**
 * "Editar" first; every other action in the "⋯" menu (deleting last, in
 * red), so the row doesn't grow with each one a movement allows.
 */
export function DetailActionBar({
  onEdit,
  onMarkApplied,
  applying,
  actions,
}: {
  onEdit: () => void;
  /** "Marcar como aplicado", for a movement still in process. */
  onMarkApplied: (() => void) | null;
  applying: boolean;
  actions: DetailAction[];
}) {
  const tt = useTranslations('transaction');
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" onClick={onEdit}>
        <PencilLine aria-hidden /> {tt('edit')}
      </Button>
      {onMarkApplied ? (
        <Button variant="outline" onClick={onMarkApplied} disabled={applying}>
          <CheckCheck aria-hidden /> {tt('markApplied')}
        </Button>
      ) : null}
      {actions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="rounded-full"
              aria-label={tt('moreActions')}
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-60">
            {actions.map((action, index) => (
              <React.Fragment key={action.key}>
                {action.destructive && index > 0 ? (
                  <DropdownMenuSeparator />
                ) : null}
                <DropdownMenuItem
                  disabled={action.disabled}
                  onSelect={action.run}
                  className={cn(
                    action.destructive &&
                      'text-expense focus:text-expense [&_svg]:!text-expense',
                  )}
                >
                  <action.icon aria-hidden /> {action.label}
                </DropdownMenuItem>
              </React.Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
