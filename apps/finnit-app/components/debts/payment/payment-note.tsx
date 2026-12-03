import type * as React from 'react';
import type { LucideIcon } from 'lucide-react-native';

import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** A short note in the payment sheet (a warning shows in the highlight tint). */
export function PaymentNote({ icon, warning, children }: { icon: LucideIcon; warning?: boolean; children: React.ReactNode }) {
  return (
    <TwView className={cn('flex-row items-start gap-2 rounded-input p-3', warning ? 'bg-highlight-10' : 'bg-track')}>
      <Icon icon={icon} size={16} color={warning ? '--highlight' : '--on-surface-variant'} />
      <Text className="flex-1 text-xs">{children}</Text>
    </TwView>
  );
}
