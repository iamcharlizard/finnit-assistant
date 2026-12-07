import * as React from 'react';
import { useRouter } from 'expo-router';
import { useTranslations } from 'use-intl';

import { confirmAdvisorAction, rejectAdvisorAction } from '@finnit/core/advisor/api';
import type { ActionView } from '@finnit/core/advisor/view';
import { TONE_TEXT } from '@finnit/ui-native/components/advisor/tone';
import { cn } from '@finnit/ui-native/lib/utils';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useGql } from '@/lib/graphql/runner';
import { appHref } from '@/lib/nav/app-href';
import { offlineSync } from '@/lib/offline/sync-service';
import { emitTransactionsChanged } from '@/lib/transactions/events';
import { requestWidgetSync } from '@/lib/widget/sync';

import { useBlockActions } from './block-actions';

const tabular = { fontVariant: ['tabular-nums' as const] };

/**
 * A change the advisor proposes (pause a recurring payment, a budget…):
 * nothing happens until "Confirmar". After it, every screen reloads and the
 * phone's offline copy pulls the change.
 */
export function ActionBlockView({ view }: { view: ActionView }) {
  const t = useTranslations('advisor');
  const router = useRouter();
  const run = useGql();
  const actions = useBlockActions();
  const [pending, setPending] = React.useState<'confirm' | 'reject' | null>(null);
  const [failed, setFailed] = React.useState(false);

  const decide = async (kind: 'confirm' | 'reject') => {
    setPending(kind);
    setFailed(false);
    try {
      const result = await (kind === 'confirm' ? confirmAdvisorAction : rejectAdvisorAction)(run, view.actionId);
      actions?.replace(result.block);
      if (kind === 'confirm' && result.block.status === 'confirmed') {
        emitTransactionsChanged();
        requestWidgetSync();
        void offlineSync.sync().catch(() => undefined);
      }
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  };

  return (
    <TwView className="gap-3">
      <Text weight="medium" className="text-sm">
        {view.summary}
      </Text>
      {view.details.length > 0 ? (
        <TwView className="gap-1 rounded-input bg-track p-3">
          {view.details.map((detail, index) => (
            <TwView key={`${detail.label}-${index}`} className="flex-row gap-2">
              <Text className="flex-1 text-xs text-on-surface-variant">{detail.label}</Text>
              <Text weight="medium" className="text-xs" style={tabular}>
                {detail.value}
              </Text>
            </TwView>
          ))}
        </TwView>
      ) : null}
      {view.statusLabel ? (
        <Text weight="medium" className={cn('text-xs', TONE_TEXT[view.tone])}>
          {view.failure ? `${view.statusLabel} · ${view.failure}` : view.statusLabel}
        </Text>
      ) : (
        <Text className="text-xs text-on-surface-variant">{t('actions.proposedHint')}</Text>
      )}
      {failed ? <Text className="text-xs text-expense">{t('errors.internal')}</Text> : null}
      {view.canDecide && actions ? (
        <TwView className="flex-row gap-2">
          <Button
            size="sm"
            label={pending === 'confirm' ? t('actions.confirming') : view.confirmLabel}
            disabled={pending !== null}
            onPress={() => void decide('confirm')}
          />
          <Button
            size="sm"
            variant="outline"
            label={pending === 'reject' ? t('actions.rejecting') : view.rejectLabel}
            disabled={pending !== null}
            onPress={() => void decide('reject')}
          />
        </TwView>
      ) : null}
      {view.href && view.status === 'confirmed' ? (
        <Button
          size="sm"
          variant="ghost"
          label={view.hrefLabel}
          className="self-start"
          onPress={() => router.push(appHref(view.href!))}
        />
      ) : null}
    </TwView>
  );
}
