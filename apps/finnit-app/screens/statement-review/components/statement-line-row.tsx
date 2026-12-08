import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { Link2, Repeat, RotateCcw } from 'lucide-react-native';

import type { StatementLineView } from '@finnit/core/statements/view';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Select } from '@finnit/ui-native/components/ui/select';
import { Text } from '@finnit/ui-native/components/ui/text';

import { ActionsMenu, type MenuAction } from '@/components/shell/actions-menu';
import { appHref } from '@/lib/nav/app-href';

const STATUS_BADGE = { pending: 'brand', matched: 'muted', created: 'success', ignored: 'outline' } as const;

/**
 * One extracted movement (the web's StatementLineRow). While the statement
 * is in review: category (new lines), ignore/restore, link to a movement
 * already registered, or unlink it.
 */
export function StatementLineRow({
  line,
  editable,
  busy,
  categories,
  onCategory,
  onStatus,
  onLink,
  onUnlink,
}: {
  line: StatementLineView;
  editable: boolean;
  busy: boolean;
  /** Category options for this line's direction. */
  categories: { value: string; label: string; hint?: string }[];
  onCategory: (categoryId: string | null) => void;
  onStatus: (status: 'pending' | 'ignored') => void;
  onLink: () => void;
  onUnlink: () => void;
}) {
  const t = useTranslations('statements');
  const tc = useTranslations('common');
  const router = useRouter();
  const ignored = line.status === 'ignored';
  const showCategory = line.kind !== 'payment';
  const menu: MenuAction[] = [
    line.status === 'matched'
      ? { key: 'unlink', label: t('lines.unlink'), icon: 'xmark.circle', onPress: onUnlink, disabled: busy }
      : { key: 'link', label: t('lines.link'), icon: 'link', onPress: onLink, disabled: busy },
    { key: 'ignore', label: t('lines.ignore'), icon: 'eye.slash', onPress: () => onStatus('ignored'), disabled: busy },
  ];

  return (
    <TwView className={cn('gap-2 rounded-2xl bg-surface p-3.5', ignored && 'opacity-60')}>
      <TwView className="flex-row items-start justify-between gap-3">
        <TwView className="min-w-0 flex-1">
          <Text weight="medium" className={cn('text-sm', ignored && 'line-through')}>
            {line.description}
          </Text>
          <Text className="mt-0.5 text-xs text-on-surface-variant">
            {line.date} · {line.kindLabel}
            {line.installments
              ? line.kind === 'installment'
                ? ` ${line.installments}`
                : ` · ${t('lines.installments', { value: line.installments })}`
              : ''}
          </Text>
        </TwView>
        <TwView className="items-end gap-1">
          <Text weight="bold" className={cn('text-sm', line.variant === 'expense' ? 'text-expense' : 'text-income')} style={{ fontVariant: ['tabular-nums'] }}>
            {line.amount}
          </Text>
          <Badge variant={STATUS_BADGE[line.status]} label={line.statusLabel} />
        </TwView>
      </TwView>

      {line.recurring || line.matchedTransactionId ? (
        <TwView className="flex-row flex-wrap gap-x-4 gap-y-1">
          {line.matchedTransactionId ? (
            <TwPressable
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: line.matchedTransactionId! } })}
              className="min-h-8 flex-row items-center gap-1"
            >
              <Icon icon={Link2} size={14} color="--brand-ink" />
              <Text weight="medium" className="text-xs text-brand-ink">
                {t('lines.viewTransaction')}
              </Text>
            </TwPressable>
          ) : null}
          {line.recurring ? (
            <TwPressable
              accessibilityRole="link"
              onPress={() => router.push(appHref(line.recurring!.href))}
              className="min-h-8 flex-row items-center gap-1"
            >
              <Icon icon={Repeat} size={14} color="--brand-ink" />
              <Text weight="medium" className="text-xs text-brand-ink">
                {t('lines.recurring', { name: line.recurring.label })}
              </Text>
            </TwPressable>
          ) : null}
        </TwView>
      ) : null}

      {editable ? (
        <TwView className="flex-row items-center gap-2">
          {line.status === 'pending' && showCategory ? (
            <TwView className="min-w-0 flex-1">
              <Select
                value={line.categoryId ?? ''}
                options={categories}
                onValueChange={(value) => onCategory(value || null)}
                placeholder={t('lines.categoryPlaceholder')}
                title={t('lines.category', { name: line.description })}
                searchable
                searchPlaceholder={t('lines.categorySearch')}
                emptyLabel={t('lines.noResults')}
                closeLabel={tc('close')}
                disabled={busy}
              />
            </TwView>
          ) : (
            <Text numberOfLines={1} className="min-w-0 flex-1 text-xs text-on-surface-variant">
              {line.status === 'pending' ? '' : (line.categoryLabel ?? '')}
            </Text>
          )}
          {ignored ? (
            <Button variant="outline" size="sm" icon={RotateCcw} label={t('lines.restore')} disabled={busy} onPress={() => onStatus('pending')} />
          ) : (
            <ActionsMenu label={t('lines.menu', { name: line.description })} actions={menu} />
          )}
        </TwView>
      ) : line.categoryLabel && !ignored ? (
        <Text className="text-xs text-on-surface-variant">{line.categoryLabel}</Text>
      ) : null}
    </TwView>
  );
}
