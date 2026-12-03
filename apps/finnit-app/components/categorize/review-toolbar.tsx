import { useTranslations } from 'use-intl';
import { Sparkles } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Checkbox } from '@finnit/ui-native/components/ui/checkbox';
import { Text } from '@finnit/ui-native/components/ui/text';

/**
 * "Por clasificar"'s toolbar: select all, how many are shown, "Sugerir con
 * IA", and accepting or rejecting every suggestion in view.
 */
export function ReviewToolbar({
  allSelected,
  onToggleAll,
  shown,
  total,
  canSuggest,
  suggesting,
  busy,
  onSuggest,
  reviewCount,
  onReviewAll,
}: {
  allSelected: boolean;
  onToggleAll: () => void;
  shown: number;
  total: number;
  /** Something selected (or in view) can be suggested. */
  canSuggest: boolean;
  suggesting: boolean;
  busy: boolean;
  onSuggest: () => void;
  /** Suggestions waiting for an answer. */
  reviewCount: number;
  onReviewAll: (action: 'accept' | 'reject') => void;
}) {
  const tc = useTranslations('categorize');
  return (
    <>
      <TwView className="flex-row flex-wrap items-center gap-2">
        <Checkbox
          checked={allSelected}
          onCheckedChange={onToggleAll}
          label={tc('selectAll')}
        />
        <Text
          accessibilityLiveRegion="polite"
          className="flex-1 px-1 text-xs text-on-surface-variant"
        >
          {tc('count', { shown: String(shown), total })}
        </Text>
        <Button
          variant="secondary"
          size="sm"
          icon={Sparkles}
          disabled={busy || !canSuggest}
          label={suggesting ? tc('suggesting') : tc('suggest')}
          onPress={onSuggest}
        />
      </TwView>
      {reviewCount > 0 ? (
        <TwView className="flex-row flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            label={tc('acceptAll', { count: reviewCount })}
            onPress={() => onReviewAll('accept')}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            label={tc('rejectAll', { count: reviewCount })}
            onPress={() => onReviewAll('reject')}
          />
        </TwView>
      ) : null}
    </>
  );
}
