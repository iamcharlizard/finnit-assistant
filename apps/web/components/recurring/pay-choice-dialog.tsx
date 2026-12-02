'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { CircleCheck, Link2, ReceiptText, type LucideIcon } from 'lucide-react';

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
import { cn } from '@finnit/ui/lib/utils';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import type { PaymentItem } from '@finnit/core/recurring/view';
import { useLocalizer } from '@/lib/i18n/client';

function Choice({
  icon: Icon,
  title,
  hint,
  onClick,
  primary = false,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 rounded-card border p-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        primary
          ? 'border-brand bg-brand/5 hover:bg-brand/10'
          : 'border-outline hover:bg-accent',
      )}
    >
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-xl',
          primary
            ? 'bg-brand/15 text-brand-ink'
            : 'bg-muted text-on-surface-variant',
        )}
      >
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-on-background">{title}</span>
        <span className="text-xs text-on-surface-variant">{hint}</span>
      </span>
    </button>
  );
}

/**
 * "Marcar pagado": how the payment was paid. Recording the expense comes
 * first; linking one already recorded; or only marking it, after a warning
 * that no expense is then recorded. A loan's payment always needs its
 * expense (no "only mark"). Mounted while open.
 */
export function PayChoiceDialog({
  item,
  busy,
  onRegister,
  onLink,
  onMarkOnly,
  onClose,
}: {
  item: PaymentItem;
  busy: boolean;
  onRegister: () => void;
  onLink: () => void;
  onMarkOnly: () => void;
  onClose: () => void;
}) {
  const exit = useDialogExit();
  const { t } = useLocalizer();
  const tp = useTranslations('recurring.pay');
  const [confirming, setConfirming] = React.useState(false);
  const canMarkOnly = !item.debtId;

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && !busy && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
        className="sm:max-w-md"
      >
        {confirming ? (
          <>
            <DialogHeader>
              <DialogTitle>{tp('confirmTitle')}</DialogTitle>
              <DialogDescription>{tp('confirmBody')}</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <p className="text-sm text-on-surface-variant">
                {tp('confirmTip')}
              </p>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {tp('back')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onMarkOnly}
              >
                {tp('confirmMark')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => exit.close(onRegister)}
              >
                {tp('confirmRegister')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{tp('title', { name: item.name })}</DialogTitle>
              <DialogDescription>
                {tp('description', {
                  date: item.dateLabel,
                  amount: item.amountLabel,
                })}
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="flex flex-col gap-2">
                <Choice
                  primary
                  icon={ReceiptText}
                  title={tp('register')}
                  hint={tp('registerHint')}
                  onClick={() => exit.close(onRegister)}
                />
                <Choice
                  icon={Link2}
                  title={tp('link')}
                  hint={tp('linkHint')}
                  onClick={() => exit.close(onLink)}
                />
                {canMarkOnly ? (
                  <Choice
                    icon={CircleCheck}
                    title={tp('markOnly')}
                    hint={tp('markOnlyHint')}
                    onClick={() => setConfirming(true)}
                  />
                ) : null}
              </div>
            </DialogBody>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
