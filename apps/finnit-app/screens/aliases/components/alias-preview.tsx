import type * as React from 'react';
import { useTranslations } from 'use-intl';
import { Eye } from 'lucide-react-native';

import type { AliasPreviewState } from '@finnit/core/aliases/types';
import { dayKeyOf, shortDate } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useLocalizer } from '@/lib/i18n/i18n-provider';

/** At most this many samples on the phone (the sheet scrolls as a whole). */
const SHOWN = 5;

/** "Coincide con N movimientos" and a few samples of the bank's text. */
export function AliasPreview({ state }: { state: AliasPreviewState }) {
  const t = useTranslations('aliases.preview');
  const l = useLocalizer();

  let body: React.ReactNode;
  if (state.status === 'idle') body = <Text className="text-sm text-on-surface-variant">{t('idle')}</Text>;
  else if (state.status === 'loading') body = <Text className="text-sm text-on-surface-variant">{t('loading')}</Text>;
  else if (state.status === 'error') body = <Text className="text-sm text-expense">{state.regexError ?? t('failed')}</Text>;
  else {
    const { count, samples, withOwnName, withOtherRule } = state.preview;
    const shown = samples.slice(0, SHOWN);
    body = (
      <>
        <Text weight="medium" className="text-sm">
          {t('count', { count })}
        </Text>
        {withOwnName > 0 ? <Text className="text-xs text-on-surface-variant">{t('keptOwn', { count: withOwnName })}</Text> : null}
        {withOtherRule > 0 ? <Text className="text-xs text-on-surface-variant">{t('keptOther', { count: withOtherRule })}</Text> : null}
        {shown.map((s) => (
          <TwView key={s.transactionId} className="flex-row items-center justify-between gap-3 border-t border-outline py-2">
            <TwView className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-xs">
                {s.original}
              </Text>
              <Text className="text-[11px] text-on-surface-variant">{shortDate(dayKeyOf(s.date), l.locale)}</Text>
            </TwView>
            <Text weight="medium" className="text-xs">
              {formatMoney(s.amount, s.currency, l.locale)}
            </Text>
          </TwView>
        ))}
        {count > shown.length && shown.length > 0 ? (
          <Text className="text-[11px] text-on-surface-variant">{t('more', { shown: shown.length, count })}</Text>
        ) : null}
      </>
    );
  }

  return (
    <TwView accessibilityLiveRegion="polite" className="gap-1 rounded-2xl bg-track p-3">
      <TwView className="flex-row items-center gap-1.5">
        <Icon icon={Eye} size={14} color="--on-surface-variant" />
        <Text weight="bold" className="text-xs uppercase text-on-surface-variant">
          {t('title')}
        </Text>
      </TwView>
      {body}
    </TwView>
  );
}
