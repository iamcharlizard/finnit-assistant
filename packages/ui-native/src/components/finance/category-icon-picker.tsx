import { ICON_COLORS, PICKABLE_ICON_KEYS, type IconKey } from '@finnit/core/finance/categories';

import { CATEGORY_ICONS } from '../../lib/category-icons';
import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { Text } from '../ui/text';

interface CategoryIconPickerProps {
  /** The icon picked; '' for automatic. */
  value: string;
  /** The icon "Automático" stands for (shown faded). */
  autoIcon: IconKey;
  onChange: (icon: string) => void;
  label: string;
  /** "Automático (por el nombre)". */
  autoLabel: string;
  /** Each icon's accessible name. */
  iconLabel: (key: IconKey) => string;
  className?: string;
}

/**
 * The web's CategoryIconPicker: "Automático" (the icon the name gives,
 * faded) and every pickable category icon, as round colored swatches.
 */
function CategoryIconPicker({ value, autoIcon, onChange, label, autoLabel, iconLabel, className }: CategoryIconPickerProps) {
  return (
    <TwView className={cn('gap-2', className)}>
      <Text weight="medium" className="px-1 text-sm">
        {label}
      </Text>
      <TwView accessibilityRole="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
        <Choice label={autoLabel} iconKey={autoIcon} selected={!value} muted onSelect={() => onChange('')} />
        {PICKABLE_ICON_KEYS.map((key) => (
          <Choice key={key} label={iconLabel(key)} iconKey={key} selected={value === key} onSelect={() => onChange(key)} />
        ))}
      </TwView>
    </TwView>
  );
}

function Choice({
  label,
  iconKey,
  selected,
  muted = false,
  onSelect,
}: {
  label: string;
  iconKey: IconKey;
  selected: boolean;
  muted?: boolean;
  onSelect: () => void;
}) {
  const Glyph = CATEGORY_ICONS[iconKey];
  return (
    <TwPressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      className={cn(
        'size-12 items-center justify-center rounded-xl border active:opacity-75',
        selected ? 'border-primary bg-primary-15' : 'border-outline',
      )}
    >
      <TwView
        className={cn('size-8 items-center justify-center rounded-full', muted && 'opacity-60')}
        style={{ backgroundColor: ICON_COLORS[iconKey] }}
      >
        <Glyph size={16} color="#ffffff" />
      </TwView>
    </TwPressable>
  );
}

export { CategoryIconPicker, type CategoryIconPickerProps };
