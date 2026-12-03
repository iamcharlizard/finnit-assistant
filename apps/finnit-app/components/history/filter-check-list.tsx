import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';

/**
 * "Seleccionar todas" when some box is unchecked (`list` set), else
 * "Deseleccionar todas".
 */
export function SelectAllToggle({
  list,
  onAll,
  onNone,
}: {
  list: readonly string[] | undefined;
  onAll: () => void;
  onNone: () => void;
}) {
  const tf = useTranslations('history.filters');
  return (
    <TwView className="flex-row">
      <Button
        variant="ghost"
        size="sm"
        label={list ? tf('selectAll') : tf('clearSelection')}
        onPress={list ? onAll : onNone}
      />
    </TwView>
  );
}

/** One filter group's boxes (accounts, types, states), with what goes above them. */
export function FilterCheckList<T extends { value: string; label: string }>({
  options,
  checked,
  onToggle,
  header,
  className,
}: {
  options: readonly T[];
  checked: (option: T) => boolean | 'indeterminate';
  onToggle: (option: T, on: boolean) => void;
  header?: ReactNode;
  className?: string;
}) {
  return (
    <TwView className={cn('gap-0.5', className)}>
      {header}
      {options.map((option) => (
        <TwView key={option.value} className="px-1 py-1">
          <Checkbox
            label={option.label}
            checked={checked(option)}
            onCheckedChange={(on) => onToggle(option, on)}
          />
        </TwView>
      ))}
    </TwView>
  );
}
