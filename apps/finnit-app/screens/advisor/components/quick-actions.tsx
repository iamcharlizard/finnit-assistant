import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Lightbulb, PiggyBank } from 'lucide-react-native';

import { suggestionsView, type AdvisorSuggestionView } from '@finnit/core/advisor/suggestions';
import { TwPressable, TwScrollView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

import { SuggestionList } from './suggestions';

function Chip({
  icon,
  label,
  hint,
  disabled,
  onPress,
}: {
  icon: typeof Lightbulb;
  label: string;
  hint: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <TwPressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="flex-row items-center gap-1.5 rounded-full border border-outline bg-surface px-3 py-1.5 active:opacity-70"
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Icon icon={icon} size={16} color="--brand-ink" />
      <Text weight="medium" className="text-sm">
        {label}
      </Text>
    </TwPressable>
  );
}

/**
 * Shortcuts over the composer once a chat has messages: "Ver opciones"
 * shows the starter questions again in a sheet, and "Gasto para mi meta de
 * ahorro" asks for the monthly spending plan at the user's savings goal.
 */
export function QuickActions({
  onPick,
  disabled,
}: {
  onPick: (s: AdvisorSuggestionView) => void;
  disabled: boolean;
}) {
  const t = useTranslations();
  const l = useLocalizer();
  const [open, setOpen] = React.useState(false);
  const savingsGoal = suggestionsView(l).find((s) => s.id === 'savingsGoal');

  return (
    <>
      <TwScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel={t('advisor.quickActions.label')}
        contentContainerClassName="gap-2 px-4 pb-1 pt-2"
        className="grow-0"
      >
        <Chip
          icon={Lightbulb}
          label={t('advisor.quickActions.options')}
          hint={t('advisor.quickActions.optionsHint')}
          disabled={false}
          onPress={() => setOpen(true)}
        />
        {savingsGoal ? (
          <Chip
            icon={PiggyBank}
            label={t('advisor.quickActions.savingsGoal')}
            hint={t('advisor.quickActions.savingsGoalHint')}
            disabled={disabled}
            onPress={() => onPick(savingsGoal)}
          />
        ) : null}
      </TwScrollView>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t('advisor.suggestions.title')}
        closeLabel={t('common.close')}
      >
        <TwScrollView style={{ flexShrink: 1 }} contentContainerClassName="pb-2">
          <SuggestionList
            disabled={disabled}
            onPick={(s) => {
              setOpen(false);
              onPick(s);
            }}
          />
        </TwScrollView>
      </Sheet>
    </>
  );
}
