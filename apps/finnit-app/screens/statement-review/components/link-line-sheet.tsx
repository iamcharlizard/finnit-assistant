import * as React from 'react';
import { useTranslations } from 'use-intl';
import { Lock } from 'lucide-react-native';

import { dayKeyOf, shortDate } from '@finnit/core/finance/dates';
import { formatMoney } from '@finnit/core/finance/money';
import { findCandidates, statementErrorMessage, type LinkCandidate } from '@finnit/core/statements/api';
import type { StatementLineView } from '@finnit/core/statements/view';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Icon } from '@finnit/ui-native/components/ui/icon';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useMaskMoney } from '@/lib/privacy/use-masked';

/**
 * "Vincular con un movimiento": movements on the same card with the same
 * amount, up to 3 days around the line's date. Picking one marks the line
 * as already registered.
 */
export function LinkLineSheet({
  accountId,
  line,
  currency,
  onClose,
  onPick,
}: {
  accountId: string;
  line: StatementLineView;
  currency: string;
  onClose: () => void;
  onPick: (transactionId: string) => void;
}) {
  const t = useTranslations('statements.linkDialog');
  const tc = useTranslations('common');
  const l = useLocalizer();
  const gql = useGql();
  const maskMoney = useMaskMoney();
  const [candidates, setCandidates] = React.useState<LinkCandidate[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    findCandidates(accountId, line, gql)
      .then((found) => live && setCandidates(found))
      .catch((e: unknown) => live && setError(statementErrorMessage(e, l.t)));
    return () => {
      live = false;
    };
  }, [accountId, line, gql, l]);

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('title')}
      description={t('description', { amount: maskMoney(formatMoney(line.rawAmount, currency, l.locale)), date: line.date })}
      closeLabel={tc('close')}
    >
      <SheetBody>
        {error ? (
          <Text className="text-sm text-expense">{error}</Text>
        ) : candidates === null ? (
          <Text accessibilityLiveRegion="polite" className="text-sm text-on-surface-variant">
            {t('searching')}
          </Text>
        ) : candidates.length === 0 ? (
          <Text className="text-sm text-on-surface-variant">{t('empty')}</Text>
        ) : (
          <TwView className="gap-2">
            {candidates.map((c) => (
              <TwView key={c.id} className="flex-row items-center gap-3 rounded-xl border border-outline p-3">
                <TwView className="min-w-0 flex-1">
                  <TwView className="flex-row items-center gap-1">
                    {c.isPrivate ? <Icon icon={Lock} size={14} color="--on-surface-variant" /> : null}
                    <Text weight="medium" numberOfLines={1} className="shrink text-sm">
                      {c.displayName}
                    </Text>
                  </TwView>
                  <Text className="text-xs text-on-surface-variant">
                    {shortDate(dayKeyOf(c.txnDate), l.locale)} · {maskMoney(formatMoney(c.amount, c.currency, l.locale))}
                  </Text>
                </TwView>
                <Button size="sm" label={t('choose')} onPress={() => onPick(c.id)} />
              </TwView>
            ))}
          </TwView>
        )}
      </SheetBody>
    </Sheet>
  );
}
