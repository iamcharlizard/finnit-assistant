import { X } from 'lucide-react-native';

import { TwPressable } from '../../lib/tw';
import { Icon } from './icon';
import { Text } from './text';

interface FilterChipProps {
  label: string;
  /** The remove button's accessible name (e.g. "Quitar Cuentas: Nu"). */
  removeLabel: string;
  onRemove: () => void;
}

/**
 * A filter in use, as a brand-tinted pill with an X: tapping it removes
 * the filter (e.g. the history's "Cuentas: Nu").
 */
function FilterChip({ label, removeLabel, onRemove }: FilterChipProps) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={removeLabel}
      onPress={onRemove}
      className="max-w-full flex-row items-center gap-1 rounded-full border border-brand-30 bg-brand-10 py-1 pr-2 pl-3"
    >
      <Text
        weight="medium"
        numberOfLines={1}
        className="shrink text-xs text-brand-ink"
      >
        {label}
      </Text>
      <Icon icon={X} size={14} color="--brand-ink" />
    </TwPressable>
  );
}

export { FilterChip, type FilterChipProps };
