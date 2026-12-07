import { useRouter } from 'expo-router';
import { CalendarSync, ChevronRight } from 'lucide-react-native';

import { TwPressable } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { appHref } from '@/lib/nav/app-href';

/**
 * Paso a meses: "Es el paso a meses de {name}…" on the bank's credit, or
 * "Pasó a meses en {name}…" on the purchase. Tapping it closes the sheet
 * and opens the purchase in installments.
 */
export function InstallmentsLinkNote({
  link,
}: {
  link: { label: string; href: string };
}) {
  const router = useRouter();
  return (
    <TwPressable
      accessibilityRole="link"
      onPress={() => {
        router.back();
        router.push(appHref(link.href));
      }}
      className="flex-row items-center gap-3 rounded-card bg-track p-4 active:opacity-80"
    >
      <Icon icon={CalendarSync} size={18} color="--brand-ink" />
      <Text className="min-w-0 flex-1 text-sm text-brand-ink">
        {link.label}
      </Text>
      <Icon icon={ChevronRight} size={16} color="--on-surface-variant" />
    </TwPressable>
  );
}
