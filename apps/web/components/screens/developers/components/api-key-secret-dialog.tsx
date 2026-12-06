'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, TriangleAlert } from 'lucide-react';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { toast } from '@finnit/ui/components/ui/toaster';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type { CreatedApiKey } from '@finnit/core/developers/request';

import { useLocalizer } from '@/lib/i18n/client';

/**
 * A key just created: its secret, shown this once (the API keeps only its
 * hash), with a copy button. Closing it forgets the secret. Mounted while open.
 */
export function ApiKeySecretDialog({
  created,
  onClose,
}: {
  created: CreatedApiKey;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const { t: tr } = useLocalizer();
  const t = useTranslations('developers.secret');
  const [copied, setCopied] = React.useState(false);
  const secretId = React.useId();

  async function copy() {
    try {
      await navigator.clipboard.writeText(created.secret);
      setCopied(true);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  return (
    <Dialog open={exit.open} onOpenChange={(open) => !open && exit.close(onClose)}>
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={tr('common.close')}
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('description', { name: created.key.name })}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <p
            role="note"
            className="flex items-start gap-2 rounded-xl border border-expense/30 bg-expense/10 p-3 text-sm text-on-background"
          >
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-expense" />
            {t('warning')}
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={secretId} className="px-1 text-sm font-medium text-on-background">
              {t('label')}
            </label>
            <div className="flex items-center gap-2">
              <input
                id={secretId}
                readOnly
                value={created.secret}
                onFocus={(e) => e.currentTarget.select()}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-outline bg-surface px-3 font-mono text-xs text-on-background"
              />
              <Button type="button" variant="outline" onClick={copy}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {t('copy')}
              </Button>
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => exit.close(onClose)}>
            {t('done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
