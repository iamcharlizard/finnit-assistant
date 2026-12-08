import * as React from 'react';
import { useTranslations } from 'use-intl';

import { aliasErrorMessage } from '@finnit/core/aliases/api';
import type { ApiMerchantAlias } from '@finnit/core/aliases/types';
import type { CategorizeCategory } from '@finnit/core/categorize/types';
import { isPrivacyLocked } from '@finnit/core/privacy/pin';
import { Button } from '@finnit/ui-native/components/ui/button';
import { Sheet, SheetBody } from '@finnit/ui-native/components/ui/sheet';
import { Text } from '@finnit/ui-native/components/ui/text';

import { useAuth } from '@/contexts/AuthContext';
import { useLocalizer } from '@/lib/i18n/i18n-provider';
import { useSyncState } from '@/lib/offline/use-sync-state';
import { AliasFields } from './alias-fields';
import { AliasFormInvalid, useAliasEditor } from './use-alias-editor';

/**
 * The web's AliasDialog: create or edit an automatic name, with a live
 * preview of the movements it matches. Mounted while open; `open` false
 * only hides it (keeping what was typed) while the privacy PIN is asked.
 */
export function AliasSheet({
  open,
  alias,
  categories,
  accounts,
  onClose,
  onSaved,
  onLocked,
}: {
  open: boolean;
  /** Null to create one. */
  alias: ApiMerchantAlias | null;
  categories: CategorizeCategory[];
  accounts: Record<string, string>;
  onClose: () => void;
  onSaved: (saved: ApiMerchantAlias, created: boolean) => void;
  /** The API wants the privacy PIN (a protected name): ask it, then come back. */
  onLocked: () => void;
}) {
  const t = useTranslations();
  const tf = useTranslations('aliases.form');
  const l = useLocalizer();
  const { user } = useAuth();
  const { online } = useSyncState();
  const editor = useAliasEditor(alias);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  async function submit() {
    setSaving(true);
    setSubmitError(null);
    try {
      const saved = await editor.save();
      onSaved(saved, !alias);
    } catch (error) {
      setSaving(false);
      if (error instanceof AliasFormInvalid) return;
      if (isPrivacyLocked(error)) return onLocked();
      setSubmitError(aliasErrorMessage(error, l.t));
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && !saving && onClose()}
      title={alias ? tf('editTitle') : tf('createTitle')}
      description={tf('description')}
      closeLabel={t('common.close')}
      footer={
        <Button
          variant="secondary"
          label={saving ? tf('saving') : alias ? tf('save') : tf('create')}
          onPress={submit}
          disabled={saving}
          className="w-full"
        />
      }
    >
      <SheetBody>
        <AliasFields editor={editor} categories={categories} accounts={accounts} hasPin={Boolean(user?.privacy.hasPin)} online={online} />
        {submitError ? (
          <Text accessibilityRole="alert" className="text-[13px] text-expense">
            {submitError}
          </Text>
        ) : null}
      </SheetBody>
    </Sheet>
  );
}
