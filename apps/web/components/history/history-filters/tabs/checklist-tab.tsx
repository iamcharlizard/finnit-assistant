'use client';

import { CheckboxRow } from '@finnit/ui/components/ui/checkbox-row';

import { isSelected, selectValues } from '@finnit/core/history/filters';
import { SelectAllToggle } from '../components/select-all-toggle';

/**
 * A group of the "Filtros" dropdown as checkboxes (accounts, types,
 * statuses): every box checked while the group doesn't narrow the list.
 */
export function ChecklistTab<T extends string>({
  options,
  selected,
  onChange,
  withSelectAll = false,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  /** Undefined: the group doesn't narrow the list. */
  selected: ReadonlyArray<T> | undefined;
  onChange: (next: T[] | undefined) => void;
  /** "Seleccionar todas" / "Deseleccionar todas" above the boxes. */
  withSelectAll?: boolean;
}) {
  const all = options.map((option) => option.value);
  return (
    <>
      {withSelectAll ? (
        <SelectAllToggle
          list={selected}
          onAll={() => onChange(undefined)}
          onNone={() => onChange([])}
        />
      ) : null}
      {options.map((option) => (
        <CheckboxRow
          key={option.value}
          label={option.label}
          checked={isSelected(selected, option.value)}
          onChange={(on) =>
            onChange(selectValues(selected, [option.value], on, all))
          }
        />
      ))}
    </>
  );
}
