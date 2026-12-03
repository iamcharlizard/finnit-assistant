'use client';

import type * as React from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Plus } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import { cn } from '@finnit/ui/lib/utils';

import type { CategoryGroup, CategoryRow } from '@finnit/core/categories/view';

import { CategoryRowLabel } from './category-row-label';

/**
 * A main category as a card that opens to show its subcategories and a
 * button to add one. `actions` draws each row's switch and menu.
 */
export function CategoryGroupCard({
  group,
  open,
  onToggle,
  actions,
  onAddSubcategory,
}: {
  group: CategoryGroup;
  open: boolean;
  onToggle: () => void;
  actions: (row: CategoryRow) => React.ReactNode;
  onAddSubcategory: () => void;
}) {
  const t = useTranslations('categories');
  const panelId = `category-${group.id}`;
  return (
    <li className="rounded-card border border-glass-border bg-surface/70 shadow-elevation">
      <div className="flex items-center gap-2 py-2 pr-2 pl-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <CategoryRowLabel row={group} main />
          <span className="hidden text-xs text-on-surface-variant sm:inline">
            {t('subcategories', { count: group.children.length })}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-on-surface-variant transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
        {actions(group)}
      </div>
      {open ? (
        <div
          id={panelId}
          className="flex flex-col gap-1 border-t border-outline/60 px-3 pt-2 pb-3"
        >
          {group.children.map((child) => (
            <div
              key={child.id}
              className="flex items-center gap-2 rounded-xl py-1 pl-6"
            >
              <CategoryRowLabel row={child} main={false} />
              {actions(child)}
            </div>
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 self-start"
            onClick={onAddSubcategory}
          >
            <Plus aria-hidden />
            {t('addSubcategory', { name: group.name })}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
