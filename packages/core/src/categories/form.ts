import type { CategoryForm } from '@finnit/core/categories/api';
import type { SettingsCategory } from '@finnit/core/categories/types';
import {
  iconKeyForName,
  isIconKey,
  type IconKey,
} from '@finnit/core/finance/categories';

/** `parentId` of a main category in the form. */
export const NO_PARENT = '';

/** The category dialog's starting values: the category's, or a new one's. */
export function initialCategoryForm(
  category: SettingsCategory | null,
  defaults?: Partial<CategoryForm>,
): CategoryForm {
  return category
    ? {
        name: category.name,
        kind: category.kind,
        parentId: category.parentId ?? NO_PARENT,
        icon: category.icon ?? '',
        excludeFromTotals: category.excludeFromTotals,
      }
    : {
        name: '',
        kind: 'expense',
        parentId: NO_PARENT,
        icon: '',
        excludeFromTotals: false,
        ...defaults,
      };
}

/**
 * The icon a category shows: the one picked, else the one its name
 * suggests, else its main category's, else "other".
 */
export function shownCategoryIcon(
  icon: string,
  name: string,
  parentIcon: string | null | undefined,
): IconKey {
  if (isIconKey(icon)) return icon;
  const byName = iconKeyForName(name);
  if (byName !== 'other') return byName;
  return isIconKey(parentIcon) ? parentIcon : 'other';
}
