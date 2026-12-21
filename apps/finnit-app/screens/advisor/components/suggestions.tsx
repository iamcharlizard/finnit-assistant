import { useTranslations } from 'use-intl';
import { Sparkles } from 'lucide-react-native';

import { suggestionsView, type AdvisorSuggestionView } from '@finnit/core/advisor/suggestions';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** The starter questions to tap: on an empty chat and in "Ver opciones". */
export function SuggestionList({
  onPick,
  disabled,
}: {
  onPick: (s: AdvisorSuggestionView) => void;
  disabled: boolean;
}) {
  const l = useLocalizer();
  return (
    <TwView className="gap-2">
      {suggestionsView(l).map((s) => (
        <TwPressable
          key={s.id}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => onPick(s)}
          className="rounded-2xl border border-outline bg-surface px-4 py-3 active:opacity-70"
        >
          <Text className="text-base">{s.label}</Text>
        </TwPressable>
      ))}
    </TwView>
  );
}

/** An empty chat: what the advisor does and starter questions to tap. */
export function Suggestions({ onPick, disabled }: { onPick: (s: AdvisorSuggestionView) => void; disabled: boolean }) {
  const t = useTranslations('advisor');
  return (
    <TwView className="gap-4 py-4">
      <TwView className="items-center gap-2 px-4">
        <TwView className="size-12 items-center justify-center rounded-full bg-brand-10">
          <Icon icon={Sparkles} size={22} color="--brand-ink" />
        </TwView>
        <Text weight="bold" className="text-center text-xl">
          {t('emptyTitle')}
        </Text>
        <Text className="text-center text-base text-on-surface-variant">{t('emptyBody')}</Text>
      </TwView>
      <Text weight="medium" className="text-sm text-on-surface-variant">
        {t('suggestions.title')}
      </Text>
      <SuggestionList onPick={onPick} disabled={disabled} />
    </TwView>
  );
}
