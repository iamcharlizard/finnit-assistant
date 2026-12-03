'use client';

import { useTranslations } from 'next-intl';

import { Label } from '@finnit/ui/components/ui/label';
import { cn } from '@finnit/ui/lib/utils';

import {
  ICON_COLORS,
  PICKABLE_ICON_KEYS,
  type IconKey,
} from '@finnit/core/finance/categories';
import { CATEGORY_ICONS } from '@/lib/finance/category-icons';

/**
 * The category dialog's icon choice: "Automático" (showing the icon it would
 * get, faded) and every pickable icon. `value` is '' for automatic.
 */
export function CategoryIconPicker({
  value,
  autoIcon,
  onChange,
}: {
  value: string;
  /** The icon "Automático" stands for. */
  autoIcon: IconKey;
  onChange: (icon: string) => void;
}) {
  const tf = useTranslations('categories.form');
  return (
    <fieldset className="flex flex-col gap-2">
      <Label asChild className="px-1">
        <legend>{tf('icon')}</legend>
      </Label>
      <div
        role="radiogroup"
        aria-label={tf('icon')}
        className="grid grid-cols-6 gap-2 sm:grid-cols-9"
      >
        <IconChoice
          label={tf('iconAuto')}
          iconKey={autoIcon}
          selected={!value}
          muted
          onSelect={() => onChange('')}
        />
        {PICKABLE_ICON_KEYS.map((key) => (
          <IconChoice
            key={key}
            label={tf(`icons.${key}`)}
            iconKey={key}
            selected={value === key}
            onSelect={() => onChange(key)}
          />
        ))}
      </div>
    </fieldset>
  );
}

function IconChoice({
  label,
  iconKey,
  selected,
  muted = false,
  onSelect,
}: {
  label: string;
  iconKey: keyof typeof CATEGORY_ICONS;
  selected: boolean;
  /** "Automático": the icon it would get, faded. */
  muted?: boolean;
  onSelect: () => void;
}) {
  const Icon = CATEGORY_ICONS[iconKey];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className={cn(
        'flex aspect-square items-center justify-center rounded-xl border outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
        selected
          ? 'border-primary bg-primary/15'
          : 'border-outline hover:bg-accent',
      )}
    >
      <span
        className={cn(
          'flex size-8 items-center justify-center rounded-full text-white',
          muted && 'opacity-60',
        )}
        style={{ backgroundColor: ICON_COLORS[iconKey] }}
      >
        <Icon aria-hidden className="size-4" />
      </span>
    </button>
  );
}
