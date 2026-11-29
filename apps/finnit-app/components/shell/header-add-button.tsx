import { Plus } from 'lucide-react-native';

import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';

/**
 * A screen's "add" in its header (Screen's `headerTools`): the bottom
 * bar's "+" at the header's size, e.g. "Nueva deuda", "Agregar cuenta".
 */
export function HeaderAddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="size-11 items-center justify-center rounded-full bg-primary active:scale-90"
    >
      <Icon icon={Plus} size={22} color="--primary-foreground" />
    </TwPressable>
  );
}
