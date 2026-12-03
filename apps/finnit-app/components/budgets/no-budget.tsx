import { useTranslations } from 'use-intl';
import { Copy, PiggyBank, Plus } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** A month without a budget: create one, or copy an earlier month's. */
export function NoBudget({
  monthLabel,
  templateLabel,
  busy,
  onCreate,
  onCopy,
}: {
  monthLabel: string;
  templateLabel: string | null;
  busy: boolean;
  onCreate: () => void;
  onCopy: () => void;
}) {
  const t = useTranslations('budgets.empty');
  return (
    <TwView className="items-center gap-3 rounded-card border border-dashed border-on-background-12 px-6 py-10">
      <Icon icon={PiggyBank} size={40} color="--on-surface-variant-50" />
      <Text weight="medium" className="text-center text-base">
        {t('title', { month: monthLabel })}
      </Text>
      <Text className="text-center text-sm text-on-surface-variant">
        {t('description')}
      </Text>
      <TwView className="mt-2 flex-row flex-wrap justify-center gap-2">
        <Button
          variant="secondary"
          icon={Plus}
          label={t('create')}
          onPress={onCreate}
          disabled={busy}
        />
        {templateLabel ? (
          <Button
            variant="outline"
            icon={Copy}
            label={t('copy', { month: templateLabel })}
            onPress={onCopy}
            disabled={busy}
          />
        ) : null}
      </TwView>
    </TwView>
  );
}
