import * as React from 'react';
import { Check } from 'lucide-react-native';

import {
  isHexColor,
  normalizeHex,
  readableTextColor,
} from '@finnit/core/format/color';

import { cn } from '../../lib/utils';
import { TwPressable, TwView } from '../../lib/tw';
import { Input } from './input';

interface ColorPreset {
  /** '#RRGGBB'. */
  value: string;
  /** Accessible name of the swatch (e.g. "Teal"). */
  label: string;
}

const DEFAULT_COLOR_PRESETS: ColorPreset[] = [
  { value: '#00696E', label: 'Teal' },
  { value: '#006688', label: 'Ocean' },
  { value: '#5B61C2', label: 'Indigo' },
  { value: '#9500CA', label: 'Purple' },
  { value: '#AD009B', label: 'Magenta' },
  { value: '#BA1A1A', label: 'Red' },
  { value: '#E8590C', label: 'Orange' },
  { value: '#F2B600', label: 'Yellow' },
  { value: '#2B8A3E', label: 'Green' },
  { value: '#252730', label: 'Graphite' },
];

const STRICT_HEX = /^#[0-9a-f]{6}$/i;

interface ColorPickerProps {
  /** Current color as '#RRGGBB'. */
  value?: string;
  /** Initial color when uncontrolled. */
  defaultValue?: string;
  /** Always called with an uppercase '#RRGGBB'. */
  onChange?: (value: string) => void;
  presets?: ColorPreset[];
  disabled?: boolean;
  className?: string;
  /* Texts (English defaults). */
  /** Accessible name of the swatch group. */
  swatchesLabel?: string;
  /** Unused on the phone (no system color wheel); kept for the web's props. */
  customLabel?: string;
  hexLabel?: string;
  invalidHexText?: string;
}

/**
 * @finnit/ui's ColorPicker: preset swatches and a hex code field (the web's
 * system color wheel has no counterpart here).
 */
function ColorPicker({
  value,
  defaultValue,
  onChange,
  presets = DEFAULT_COLOR_PRESETS,
  disabled = false,
  className,
  swatchesLabel = 'Preset colors',
  hexLabel = 'Hex code',
  invalidHexText = 'Use the format #RRGGBB.',
}: ColorPickerProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue);
  const raw = value ?? internalValue;
  const current = raw && isHexColor(raw) ? normalizeHex(raw) : undefined;

  // Draft text for the hex field; resynced when `value` changes from outside.
  const [draft, setDraft] = React.useState(current ?? '');
  const [syncedValue, setSyncedValue] = React.useState(current);
  const [showError, setShowError] = React.useState(false);
  if (syncedValue !== current) {
    setSyncedValue(current);
    setDraft(current ?? '');
    setShowError(false);
  }

  const commit = (hex: string) => {
    const normalized = normalizeHex(hex);
    setDraft(normalized);
    setShowError(false);
    if (value === undefined) setInternalValue(normalized);
    onChange?.(normalized);
  };

  return (
    <TwView className={cn('gap-4', className)}>
      <TwView
        accessibilityRole="radiogroup"
        accessibilityLabel={swatchesLabel}
        className="flex-row flex-wrap gap-2"
      >
        {presets.map((preset) => {
          const hex = normalizeHex(preset.value);
          const selected = hex === current;
          return (
            <TwPressable
              key={hex}
              accessibilityRole="radio"
              accessibilityLabel={preset.label}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => commit(hex)}
              className={cn(
                'size-10 items-center justify-center rounded-full border-2',
                selected ? 'border-on-background' : 'border-transparent',
                disabled && 'opacity-50',
              )}
            >
              <TwView
                className="size-8 items-center justify-center rounded-full"
                style={{ backgroundColor: hex }}
              >
                {selected ? (
                  <Check
                    size={16}
                    color={readableTextColor(hex)}
                    strokeWidth={2.5}
                  />
                ) : null}
              </TwView>
            </TwPressable>
          );
        })}
      </TwView>
      <TwView className="flex-row items-start gap-3">
        <TwView
          className="mt-1 size-11 rounded-full border border-outline"
          style={current ? { backgroundColor: current } : undefined}
        />
        <TwView className="flex-1">
          <Input
            accessibilityLabel={hexLabel}
            placeholder="#RRGGBB"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            disabled={disabled}
            value={draft}
            error={showError ? invalidHexText : undefined}
            onChangeText={(text) => {
              let next = text.trim();
              if (next && !next.startsWith('#')) next = `#${next}`;
              setDraft(next.toUpperCase());
              if (STRICT_HEX.test(next)) commit(next);
            }}
            onBlur={() => setShowError(draft !== '' && !STRICT_HEX.test(draft))}
          />
        </TwView>
      </TwView>
    </TwView>
  );
}

export {
  ColorPicker,
  DEFAULT_COLOR_PRESETS,
  type ColorPickerProps,
  type ColorPreset,
};
