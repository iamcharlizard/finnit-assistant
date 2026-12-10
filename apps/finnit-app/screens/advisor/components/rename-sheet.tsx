import * as React from 'react';
import { useTranslations } from 'use-intl';

import { TwView } from '@finnit/ui-native/lib/tw';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Input } from '@finnit/ui-native/components/ui/input';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { toast } from '@finnit/ui-native/components/ui/toaster';

import { toastError } from '@/lib/feedback/toasts';
import { useLocalizer } from '@/lib/i18n/i18n-provider';

const MAX_TITLE = 80;

/**
 * "Cambiar nombre" of a conversation (open while `initial` isn't null).
 * Give it a `key` per conversation so the field starts with its title.
 */
export function RenameSheet({
  initial,
  onClose,
  onSave,
}: {
  initial: string | null;
  onClose: () => void;
  onSave: (title: string) => Promise<void>;
}) {
  const t = useTranslations('advisor.conversations');
  const l = useLocalizer();
  const [title, setTitle] = React.useState(initial ?? '');
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(title.trim());
      toast.success(l.t('advisor.toasts.renamed'));
      onClose();
    } catch (error) {
      // The sheet stays open with what was typed.
      toastError(l.t('advisor.toasts.renameFailed'), error, l.t);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={initial !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t('renameTitle')}
      closeLabel={t('cancel')}
      footer={
        <TwView className="flex-row gap-2">
          <Button variant="outline" label={t('cancel')} className="flex-1" onPress={onClose} />
          <Button
            label={t('save')}
            className="flex-1"
            disabled={saving || title.trim().length === 0}
            onPress={() => void save()}
          />
        </TwView>
      }
    >
      <SheetBody>
        <Input
          label={t('renameLabel')}
          value={title}
          onChangeText={setTitle}
          maxLength={MAX_TITLE}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
      </SheetBody>
    </Sheet>
  );
}
