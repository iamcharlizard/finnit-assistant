import { useTranslations } from 'use-intl';
import { Sparkles } from 'lucide-react-native';

import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

type CategoryOption = { value: string; label: string; hint?: string };

/** The category picker, with the "Sugerida" pill from the user's own patterns. */
export function EditCategoryField({
  value,
  options,
  suggestion,
  onChange,
}: {
  value: string;
  options: CategoryOption[];
  suggestion: { categoryId: string; label: string } | null;
  onChange: (categoryId: string) => void;
}) {
  const t = useTranslations('transaction');
  const tc = useTranslations('common');
  return (
    <TwView className="gap-2">
      <Select
        label={t('form.category')}
        value={value || null}
        options={options}
        onValueChange={onChange}
        placeholder={t('form.categoryPlaceholder')}
        searchable
        searchPlaceholder={t('form.categorySearch')}
        emptyLabel={t('form.noResults')}
        closeLabel={tc('close')}
      />
      {suggestion ? (
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={t('form.suggestedApply', { category: suggestion.label })}
          onPress={() => onChange(suggestion.categoryId)}
          className="min-h-9 flex-row items-center gap-1.5 self-start rounded-full bg-primary-15 px-3"
        >
          <Icon icon={Sparkles} size={14} color="--brand-ink" />
          <Text weight="medium" className="text-sm">
            {t('form.suggested', { category: suggestion.label })}
          </Text>
        </TwPressable>
      ) : null}
    </TwView>
  );
}
