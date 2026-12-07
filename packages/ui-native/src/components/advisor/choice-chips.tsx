import { Check } from 'lucide-react-native';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';

interface ChoiceChipsProps {
  options: { id: string; label: string }[];
  selected: string[];
  /** Several can be picked (then `onSubmit` sends them). */
  multi?: boolean;
  /** Answered already, or waiting: the chips can't change. */
  disabled?: boolean;
  /** Single choice: the tapped option; multi: the options picked now. */
  onChange: (ids: string[]) => void;
  /** The send button's text (multi choice). */
  submitLabel?: string;
  onSubmit?: () => void;
}

/**
 * Answers to pick as pills (@finnit/ui's ChoiceChips; `onPress` inside).
 * Single choice reports the tapped option at once; multi choice toggles
 * them and shows the send button once something is picked.
 */
function ChoiceChips({ options, selected, multi = false, disabled = false, onChange, submitLabel, onSubmit }: ChoiceChipsProps) {
  const toggle = (id: string) => {
    if (!multi) return onChange([id]);
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };
  return (
    <TwView className="gap-3">
      <TwView className="flex-row flex-wrap gap-2" accessibilityRole={multi ? undefined : 'radiogroup'}>
        {options.map((option) => {
          const on = selected.includes(option.id);
          return (
            <TwPressable
              key={option.id}
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on, disabled }}
              accessibilityLabel={option.label}
              disabled={disabled}
              onPress={() => toggle(option.id)}
              className={cn(
                'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3.5 py-1.5 active:opacity-70',
                on ? 'border-brand-30 bg-brand-10' : 'border-outline bg-surface',
                disabled && !on && 'opacity-50',
              )}
            >
              {on ? <Icon icon={Check} size={14} color="--brand-ink" /> : null}
              <Text weight="medium" className={cn('text-sm', on ? 'text-brand-ink' : 'text-on-background')}>
                {option.label}
              </Text>
            </TwPressable>
          );
        })}
      </TwView>
      {multi && onSubmit && submitLabel && !disabled ? (
        <Button size="sm" label={submitLabel} className="self-start" disabled={selected.length === 0} onPress={onSubmit} />
      ) : null}
    </TwView>
  );
}

export { ChoiceChips, type ChoiceChipsProps };
