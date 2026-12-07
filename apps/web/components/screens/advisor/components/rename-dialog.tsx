'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { Input } from '@finnit/ui/components/ui/input';
import { toast } from '@finnit/ui/components/ui/toaster';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { gql, requestErrorMessage } from '@/lib/graphql/client';
import { renameConversation } from '@finnit/core/advisor/api';

const TITLE_MAX = 120;

/** Renames a conversation; mounted only while open. */
export function RenameDialog({
  id,
  title,
  onClose,
  onRenamed,
}: {
  id: string;
  title: string;
  onClose: () => void;
  onRenamed: (title: string) => void;
}) {
  const exit = useDialogExit();
  const t = useTranslations('advisor.conversations');
  const tr = useTranslations();
  const [value, setValue] = React.useState(title);
  const [saving, setSaving] = React.useState(false);
  const trimmed = value.trim();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const renamed = await renameConversation(gql, id, trimmed);
      exit.after(onRenamed)(renamed.title ?? trimmed);
    } catch (error) {
      toast.error(requestErrorMessage(error, tr));
      setSaving(false);
    }
  }

  return (
    <Dialog open={exit.open} onOpenChange={(o) => !o && exit.close(onClose)}>
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('cancel')}
      >
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t('renameTitle')}</DialogTitle>
          </DialogHeader>
          <Input
            label={t('renameLabel')}
            value={value}
            maxLength={TITLE_MAX}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => exit.close(onClose)}
            >
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={!trimmed || saving}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
