import { CircleAlert } from 'lucide-react-native';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** A message from the bank or the flow (wrong password, an account that couldn't link…). */
export function AlertMessage({ message }: { message: string }) {
  return (
    <TwView
      accessibilityRole="alert"
      className="flex-row gap-2 rounded-xl border border-expense-30 bg-expense-10 p-3"
    >
      <Icon icon={CircleAlert} size={16} color="--expense" />
      <Text className="flex-1 text-sm text-expense">{message}</Text>
    </TwView>
  );
}
