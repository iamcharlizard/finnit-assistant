'use client';

import { useTranslations } from 'next-intl';
import { EllipsisVertical, Pencil, Trash2 } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@finnit/ui/components/ui/dropdown-menu';
import { Switch } from '@finnit/ui/components/ui/switch';

import type { CategoryRow } from '@finnit/core/categories/view';

/**
 * A category's show/hide switch and, for the user's own ones, a menu to
 * edit or delete it.
 */
export function CategoryRowActions({
  row,
  disabled,
  onHiddenChange,
  onEdit,
  onDelete,
}: {
  row: CategoryRow;
  disabled: boolean;
  onHiddenChange: (hidden: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('categories');
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Switch
        checked={!row.hidden}
        onCheckedChange={(shown) => onHiddenChange(!shown)}
        disabled={disabled}
        aria-label={t(row.hidden ? 'showOne' : 'hideOne', {
          name: row.name,
        })}
      />
      {row.editable ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('actions', { name: row.name })}
            >
              <EllipsisVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden /> {t('edit')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onDelete} className="text-expense">
              <Trash2 aria-hidden className="text-expense!" /> {t('remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        // Keeps the switches lined up with the rows that have a menu.
        <span aria-hidden className="size-11" />
      )}
    </div>
  );
}
