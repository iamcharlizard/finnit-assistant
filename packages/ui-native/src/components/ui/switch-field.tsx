import { cn } from '../../lib/utils';
import { TwView } from '../../lib/tw';
import { Switch } from './switch';
import { Text } from './text';

interface SwitchFieldProps {
  label: string;
  /** A line of help under the label. */
  hint?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A setting turned on or off: its label and a short hint on the left, the
 * switch on the right. The label names the switch for screen readers (the
 * web's `id`, which ties its label to the switch, isn't needed here).
 */
function SwitchField({
  label,
  hint,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SwitchFieldProps) {
  return (
    <TwView className={cn('flex-row items-center gap-3', className)}>
      <TwView className="min-w-0 flex-1 gap-0.5">
        <Text className="text-sm">{label}</Text>
        {hint ? <Text className="text-xs text-on-surface-variant">{hint}</Text> : null}
      </TwView>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        accessibilityLabel={label}
      />
    </TwView>
  );
}

export { SwitchField, type SwitchFieldProps };
