import { useTranslations } from 'use-intl';
import { OctagonAlert, TriangleAlert } from 'lucide-react-native';

import type { AlertItem } from '@finnit/core/budgets/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

/** Caps at 80% or more of their limit, the fullest first. */
export function AlertsList({ alerts }: { alerts: AlertItem[] }) {
  const t = useTranslations('budgets.alerts');
  if (alerts.length === 0) return null;
  return (
    <TwView className="gap-2">
      <Text accessibilityRole="header" weight="bold" className="px-1 text-lg">
        {t('title')}
      </Text>
      {alerts.map((alert) => (
        <TwView
          key={alert.categoryId}
          className={cn(
            'flex-row items-start gap-2 rounded-input border p-3',
            alert.status === 'over'
              ? 'border-expense-30 bg-expense-5'
              : 'border-[rgba(245,158,11,0.3)] bg-[rgba(245,158,11,0.05)]',
          )}
        >
          <Icon
            icon={alert.status === 'over' ? OctagonAlert : TriangleAlert}
            size={16}
            color={alert.status === 'over' ? '--expense' : '--highlight'}
          />
          <Text className="flex-1 text-sm">{alert.text}</Text>
        </TwView>
      ))}
    </TwView>
  );
}
