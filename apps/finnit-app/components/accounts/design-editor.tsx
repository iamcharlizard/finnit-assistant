import { useTranslations } from 'use-intl';

import type { DesignMode, DesignValue } from '@finnit/core/accounts/form';
import { TwView } from '@finnit/ui-native/lib/tw';
import { ColorPicker, DEFAULT_COLOR_PRESETS } from '@finnit/ui-native/components/ui/color-picker';
import { Text } from '@finnit/ui-native/components/ui/text';
import { ToggleGroup } from '@finnit/ui-native/components/ui/toggle-group';

const MODES: DesignMode[] = ['preset', 'solid', 'gradient'];

// DEFAULT_COLOR_PRESETS order: teal, ocean, indigo, purple, magenta, red,
// orange, yellow, green, graphite.
const COLOR_KEYS = ['teal', 'ocean', 'indigo', 'purple', 'magenta', 'red', 'orange', 'yellow', 'green', 'graphite'] as const;

/** Card look (the web's DesignEditor): Finnit's preset, one color or a two-color gradient. */
export function DesignEditor({ value, onChange }: { value: DesignValue; onChange: (value: DesignValue) => void }) {
  const t = useTranslations('accounts.design');
  const te = useTranslations('accounts.errors');
  const presets = DEFAULT_COLOR_PRESETS.map((preset, i) => ({
    value: preset.value,
    label: COLOR_KEYS[i] ? t(`colors.${COLOR_KEYS[i]}`) : preset.label,
  }));
  const pickerTexts = {
    swatchesLabel: t('swatches'),
    customLabel: t('custom'),
    hexLabel: t('hex'),
    invalidHexText: te('hex'),
  };

  return (
    <TwView className="gap-4">
      <ToggleGroup
        accessibilityLabel={t('modeLabel')}
        options={MODES.map((mode) => ({ value: mode, label: t(mode) }))}
        value={value.mode}
        onValueChange={(mode) => onChange({ ...value, mode })}
      />
      {value.mode !== 'preset' ? (
        <TwView className="gap-2">
          <Text weight="medium" className="px-1 text-sm">
            {t('primary')}
          </Text>
          <ColorPicker value={value.primary} onChange={(primary) => onChange({ ...value, primary })} presets={presets} {...pickerTexts} />
        </TwView>
      ) : null}
      {value.mode === 'gradient' ? (
        <TwView className="gap-2">
          <Text weight="medium" className="px-1 text-sm">
            {t('secondary')}
          </Text>
          <ColorPicker value={value.secondary} onChange={(secondary) => onChange({ ...value, secondary })} presets={presets} {...pickerTexts} />
        </TwView>
      ) : null}
      {value.mode !== 'preset' ? <Text className="px-1 text-xs text-on-surface-variant">{t('textNote')}</Text> : null}
    </TwView>
  );
}
