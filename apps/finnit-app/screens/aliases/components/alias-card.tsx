import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';
import { ArrowLeftRight, Lock, LockKeyhole, Pencil, Trash2 } from 'lucide-react-native';

import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import { formatMoney } from '@finnit/core/finance/money';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwPressable, TwView } from '@finnit/ui-native/lib/tw';
import { Badge } from '@finnit/ui-native/components/ui/badge';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Switch } from '@finnit/ui-native/components/ui/switch';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/**
 * One automatic name: its pattern (hidden while locked), category, matches,
 * this month's and year's spending, on/off, edit (tapping it too) and
 * delete (or "Desbloquear").
 */
export function AliasCard({
  alias,
  transferAccount,
  month,
  busy,
  onToggle,
  onEdit,
  onDelete,
}: {
  alias: ApiMerchantAlias;
  /** The account its movements go to as transfers, by name. */
  transferAccount: string | undefined;
  /** "YYYY-MM": the month "Ver movimientos" opens. */
  month: string;
  busy: boolean;
  onToggle: (active: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('aliases');
  const l = useLocalizer();
  const router = useRouter();
  const locked = alias.locked;
  const money = (amount: number, currency: string) =>
    formatMoney(amount, currency, l.locale);
  const details = [
    alias.category?.name ?? t('noCategory'),
    t('matches', { count: alias.matchCount }),
    alias.priority !== 0 ? t('priority', { priority: alias.priority }) : null,
  ].filter(Boolean);
  return (
    <TwView
      className={cn(
        'gap-3 rounded-card bg-surface p-4',
        !alias.active && 'opacity-75',
      )}
    >
      <TwView className="flex-row items-start justify-between gap-3">
        <TwPressable
          accessibilityRole="button"
          accessibilityLabel={
            locked ? t('unlock') : t('editLabel', { name: alias.displayName })
          }
          disabled={busy}
          onPress={() => (locked ? router.push('/privacy-unlock') : onEdit())}
          className="min-w-0 flex-1 gap-1 active:opacity-75"
        >
          <TwView className="flex-row flex-wrap items-center gap-2">
            {alias.isPrivate ? (
              <Icon
                icon={Lock}
                size={16}
                color="--on-surface-variant"
              />
            ) : null}
            <Text weight="medium" className="shrink text-base">
              {alias.displayName}
            </Text>
            {alias.isProtected ? (
              <Badge variant="highlight" label={t('protected')} />
            ) : alias.isPrivate ? (
              <Badge variant="muted" label={t('private')} />
            ) : null}
            {!alias.active ? (
              <Badge variant="outline" label={t('inactive')} />
            ) : null}
          </TwView>
          <Text className="text-xs text-on-surface-variant">
            {locked || alias.pattern === null
              ? t('lockedPattern')
              : `${t(`matchShort.${alias.matchType}`)}: ${alias.pattern}`}
          </Text>
          <Text className="text-xs text-on-surface-variant">
            {details.join(' · ')}
          </Text>
          {transferAccount ? (
            <TwView className="flex-row items-center gap-1">
              <Icon
                icon={ArrowLeftRight}
                size={14}
                color="--on-surface-variant"
              />
              <Text className="text-xs text-on-surface-variant">
                {t('transferTo', { account: transferAccount })}
              </Text>
            </TwView>
          ) : null}
          {alias.month ? (
            <Text className="mt-1 text-sm">
              {t('spending.month', {
                amount: money(
                  alias.month.total,
                  alias.month.currency,
                ),
                count: alias.month.count,
              })}
              {alias.year && alias.year.count > 0 ? (
                <Text className="text-sm text-on-surface-variant">{` · ${t('spending.year', { amount: money(alias.year.total, alias.year.currency) })}`}</Text>
              ) : null}
            </Text>
          ) : null}
        </TwPressable>
        <Switch
          checked={alias.active}
          disabled={busy}
          onCheckedChange={(active) =>
            locked
              ? router.push('/privacy-unlock')
              : onToggle(active)
          }
          accessibilityLabel={t('activeLabel', {
            name: alias.displayName,
          })}
        />
      </TwView>
      <TwView className="flex-row flex-wrap items-center justify-between gap-1">
        <Button
          variant="link"
          size="sm"
          label={t('spending.view')}
          onPress={() =>
            router.navigate({
              pathname: '/history',
              params: { alias: alias.id, month },
            })
          }
        />
        {locked ? (
          <Button
            variant="outline"
            size="sm"
            icon={LockKeyhole}
            label={t('unlock')}
            onPress={() => router.push('/privacy-unlock')}
          />
        ) : (
          <TwView className="flex-row items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              icon={Pencil}
              label={t('edit')}
              accessibilityLabel={t('editLabel', { name: alias.displayName })}
              disabled={busy}
              onPress={onEdit}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              label={t('delete')}
              accessibilityLabel={t('deleteLabel', { name: alias.displayName })}
              disabled={busy}
              onPress={onDelete}
            />
          </TwView>
        )}
      </TwView>
    </TwView>
  );
}
