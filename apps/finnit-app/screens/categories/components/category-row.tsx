import { useTranslations } from 'use-intl';

import type { CategoryRow as Row } from '@finnit/core/categories/view';
import { ICON_COLORS } from '@finnit/core/finance/categories';
import { CATEGORY_ICONS } from '@finnit/ui-native/lib/category-icons';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';

/**
 * One category of the settings list: icon, name, badges, this month's
 * movements and the show/hide switch. The user's own open "Editar" on tap
 * and have "⋮" (editar, subcategoría, eliminar); a catalog main category's
 * "⋮" only adds a subcategory.
 */
export function CategoryRow({
  item,
  main,
  parent,
  busy,
  onHiddenChange,
  onExcludedChange,
  onEdit,
  onAddSubcategory,
  onDelete,
}: {
  item: Row;
  main: boolean;
  parent?: Row;
  busy: boolean;
  onHiddenChange: (hidden: boolean) => void;
  onExcludedChange: (excluded: boolean) => void;
  onEdit: () => void;
  onAddSubcategory: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('categories');
  const own = item.editable;
  // A subcategory of one left out of the totals follows it.
  const inherited = Boolean(parent?.excludeFromTotals);
  const Glyph = CATEGORY_ICONS[item.iconKey];
  const actions: MenuAction[] = [
    ...(own ? [{ key: 'edit', label: t('edit'), icon: 'pencil' as const, onPress: onEdit }] : []),
    ...(main && !item.hidden
      ? [{ key: 'sub', label: t('addSubcategory', { name: item.name }), icon: 'plus' as const, onPress: onAddSubcategory }]
      : []),
    ...(own ? [{ key: 'delete', label: t('remove'), icon: 'trash' as const, onPress: onDelete, destructive: true }] : []),
  ];

  return (
    <TwView className={cn('min-h-14 flex-row items-center gap-2', !main && 'pl-8')}>
      <TwPressable
        accessibilityRole={own ? 'button' : undefined}
        accessibilityLabel={own ? `${item.name}, ${t('edit')}` : undefined}
        disabled={!own || busy}
        onPress={onEdit}
        className={cn('min-w-0 flex-1 flex-row items-center gap-3 py-1', own && 'active:opacity-75', item.hidden && 'opacity-50')}
      >
        <TwView
          className={cn('shrink-0 items-center justify-center rounded-full', main ? 'size-10' : 'size-8')}
          style={{ backgroundColor: ICON_COLORS[item.iconKey] }}
        >
          <Glyph size={main ? 20 : 16} color="#ffffff" />
        </TwView>
        <TwView className="min-w-0 flex-1">
          <TwView className="flex-row flex-wrap items-center gap-2">
            <Text weight={main ? 'bold' : 'regular'} numberOfLines={1} className={cn('shrink', main ? 'text-base' : 'text-sm')}>
              {item.name}
            </Text>
            {item.isDefault ? null : <Badge variant="highlight" label={t('own')} />}
            {item.excludeFromTotals ? <Badge variant="muted" label={t('untracked')} /> : null}
          </TwView>
          <Text className="text-xs text-on-surface-variant">{item.hidden ? t('hiddenHint') : t('thisMonth', { count: item.count })}</Text>
          {own && !inherited ? (
            <TwPressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => onExcludedChange(!item.excludeFromTotals)}
              className="self-start py-1"
            >
              <Text weight="medium" className="text-xs text-brand-ink">
                {item.excludeFromTotals ? t('countInTotals') : t('leaveOutOfTotals')}
              </Text>
            </TwPressable>
          ) : null}
        </TwView>
      </TwPressable>
      <Switch
        checked={!item.hidden}
        disabled={busy}
        onCheckedChange={(shown) => onHiddenChange(!shown)}
        accessibilityLabel={t(item.hidden ? 'showOne' : 'hideOne', { name: item.name })}
      />
      {actions.length > 0 ? <ActionsMenu label={t('actions', { name: item.name })} actions={actions} /> : <TwView className="w-10" />}
    </TwView>
  );
}
