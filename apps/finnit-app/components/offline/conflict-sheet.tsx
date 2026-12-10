import * as React from 'react';
import { useTranslations } from 'use-intl';

import {
  CONFLICT_REFERENCES,
  conflictValueText,
  syncTime,
} from '@finnit/core/offline/conflict-values';
import { conflictFields, conflictKind } from '@finnit/core/offline/conflicts';
import { canRestore, restoreLimit } from '@finnit/core/offline/engine';
import type { Conflict } from '@finnit/core/offline/types';
import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError } from '@/lib/feedback/toasts';
import { useLocale, useLocalizer } from '@/lib/i18n/i18n-provider';
import { offlineSync } from '@/lib/offline/sync-service';

/** The names of the rows a conflict's fields point at, from the device's copy. */
function useReferenceNames(conflict: Conflict, fields: { field: string; mine: unknown; server: unknown }[]) {
  const [names, setNames] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const store = offlineSync.store;
      if (!store) return;
      const out: Record<string, string> = {};
      for (const f of fields) {
        const entity = CONFLICT_REFERENCES[f.field];
        if (!entity) continue;
        for (const id of [f.mine, f.server]) {
          if (typeof id !== 'string' || out[id]) continue;
          const row = await store.get(entity, id);
          if (row?.name) out[id] = String(row.name);
        }
      }
      if (!cancelled) setNames(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [conflict.opId, fields]);
  return names;
}

/** The two versions side by side, with when each was saved; the user keeps one. */
export function ConflictSheet({ conflict, onClose }: { conflict: Conflict; onClose: () => void }) {
  const t = useTranslations('offline');
  const tc = useTranslations('common');
  const { locale } = useLocale();
  const l = useLocalizer();
  const kind = conflictKind(conflict);
  const fields = React.useMemo(() => conflictFields(conflict), [conflict]);
  const names = useReferenceNames(conflict, fields);
  const currency = String(conflict.mine?.currency ?? conflict.server?.currency ?? 'MXN');
  const show = (field: string, value: unknown): string =>
    conflictValueText(field, value, {
      names,
      currency,
      locale,
      labels: {
        none: t('noValue'),
        yes: t('yes'),
        no: t('no'),
        objectFields: (count) => t('objectFields', { count }),
      },
    });
  const fieldLabel = (field: string) => (t.has(`fields.${field}` as never) ? t(`fields.${field}` as never) : field);
  const choose = (choice: 'mine' | 'server') => {
    onClose();
    offlineSync.resolve(conflict.opId, choice).then(
      () => toast.success(t('toasts.resolved')),
      (error: unknown) => toastError(t('toasts.resolveFailed'), error, l.t),
    );
  };
  // Deleted on the server: "Restaurar" only where the API can bring it back.
  const restorable = kind !== 'deleted-there' || canRestore(conflict);
  const limit = kind === 'deleted-there' ? restoreLimit(conflict) : null;
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('conflictsTitle')}
      description={kind === 'deleted-there' ? t('deletedThere') : kind === 'deleted-here' ? t('deletedHere') : t('conflictHint')}
      closeLabel={tc('close')}
      footer={
        <TwView className="gap-2">
          {limit ? <Text className="text-center text-xs text-on-surface-variant">{t(`restoreLimits.${limit}`)}</Text> : null}
          {kind === 'deleted-there' && restorable ? (
            <Text className="text-center text-xs text-on-surface-variant">{t('restoreNote')}</Text>
          ) : null}
          {restorable ? (
            <Button
              label={kind === 'deleted-here' ? t('keepDeleted') : kind === 'deleted-there' ? t('restoreEdited') : t('keepMine')}
              onPress={() => choose('mine')}
              className="w-full"
            />
          ) : null}
          <Button
            variant={restorable ? 'outline' : 'primary'}
            label={
              kind === 'deleted-there'
                ? restorable
                  ? t('keepDeleted')
                  : t('acceptDeleted')
                : kind === 'deleted-here'
                  ? t('restoreEdited')
                  : t('keepServer')
            }
            onPress={() => choose('server')}
            className="w-full"
          />
        </TwView>
      }
    >
      <SheetBody>
        <TwView className="flex-row gap-3">
          <Text weight="medium" className="flex-1 text-xs uppercase text-on-surface-variant">
            {t('mine')}
          </Text>
          <Text weight="medium" className="flex-1 text-xs uppercase text-on-surface-variant">
            {t('server')}
          </Text>
        </TwView>
        <TwView className="flex-row gap-3">
          <Text className="flex-1 text-xs text-on-surface-variant">{t('writtenAt', { when: syncTime(conflict.mineWrittenAt, locale) })}</Text>
          <Text className="flex-1 text-xs text-on-surface-variant">
            {conflict.serverWrittenAt ? t('writtenAt', { when: syncTime(conflict.serverWrittenAt, locale) }) : t('noValue')}
          </Text>
        </TwView>
        {fields.map((f) => (
          <TwView key={f.field} className="gap-1 rounded-[16px] border border-outline bg-surface p-3">
            <Text weight="medium" className="text-xs text-on-surface-variant">
              {fieldLabel(f.field)}
            </Text>
            <TwView className="flex-row gap-3">
              <Text className="flex-1 text-sm">{conflict.mine ? show(f.field, f.mine) : t('keepDeleted')}</Text>
              <Text className="flex-1 text-sm">{conflict.server ? show(f.field, f.server) : t('keepDeleted')}</Text>
            </TwView>
          </TwView>
        ))}
      </SheetBody>
    </Sheet>
  );
}
