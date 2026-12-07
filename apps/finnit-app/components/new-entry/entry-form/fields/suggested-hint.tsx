import { Sparkles } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** "Sugerida…" under a field the form filled in by itself. */
export function SuggestedHint({ label }: { label: string }) {
  return (
    <TwView className="flex-row items-center gap-1 px-1">
      <Icon icon={Sparkles} size={14} color="--violet-ink" />
      <Text className="flex-1 text-xs text-on-surface-variant">{label}</Text>
    </TwView>
  );
}
