import { useTranslations } from 'use-intl';
import { MessageSquare } from 'lucide-react-native';

import type { ApiAdvisorConversation } from '@finnit/core/advisor/request';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu } from '@/components/shell/actions-menu';

/** A conversation in the list: its title and when it was last used; "⋮" renames or deletes it. */
export function ConversationRow({
  conversation,
  when,
  onOpen,
  onRename,
  onDelete,
}: {
  conversation: ApiAdvisorConversation;
  /** "Hoy", "3 dic". */
  when: string;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('advisor.conversations');
  const title = conversation.title || t('untitled');
  return (
    <TwView className="flex-row items-center gap-2 rounded-2xl border border-outline bg-surface pl-4 pr-1">
      <TwPressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${when}`}
        onPress={onOpen}
        className="min-h-14 flex-1 flex-row items-center gap-3 py-3 active:opacity-70"
      >
        <Icon icon={MessageSquare} size={18} color="--on-surface-variant" />
        <TwView className="flex-1 gap-0.5">
          <Text weight="medium" numberOfLines={1} className="text-sm">
            {title}
          </Text>
          <Text className="text-xs text-on-surface-variant">{when}</Text>
        </TwView>
      </TwPressable>
      <ActionsMenu
        label={title}
        actions={[
          { key: 'rename', label: t('rename'), icon: 'pencil', onPress: onRename },
          { key: 'delete', label: t('delete'), icon: 'trash', onPress: onDelete, destructive: true },
        ]}
      />
    </TwView>
  );
}
