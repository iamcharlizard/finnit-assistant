'use client';

import * as React from 'react';
import { Mail, UserCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@finnit/ui/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@finnit/ui/components/ui/dialog';
import { Label } from '@finnit/ui/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@finnit/ui/components/ui/select';
import { Textarea } from '@finnit/ui/components/ui/textarea';
import { useDialogExit } from '@finnit/ui/lib/use-dialog-exit';

import { adminErrorMessage } from '@/lib/admin/errors';
import {
  SUPPORT_STATUSES,
  UPDATE_SUPPORT_REQUEST_MUTATION,
  receivedAt,
  replyHref,
  type SupportRequestNode,
  type SupportStatus,
} from '@/lib/admin/support';
import { gql } from '@/lib/graphql/client';

const NOTE_MAX = 4000;

/**
 * A support request: the message, who sent it (with a mailto: link to
 * answer by hand), its status and the admins' internal note.
 */
export function SupportRequestDialog({
  request,
  onClose,
  onSaved,
}: {
  request: SupportRequestNode;
  onClose: () => void;
  onSaved: (request: SupportRequestNode) => void;
}) {
  const t = useTranslations();
  // Closes with the exit animation before telling the parent.
  const exit = useDialogExit();
  const [status, setStatus] = React.useState<SupportStatus>(request.status);
  const [note, setNote] = React.useState(request.internalNote ?? '');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();
  const changed =
    status !== request.status || note.trim() !== (request.internalNote ?? '');

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const data = await gql<{ updateSupportRequest: SupportRequestNode }>(
        UPDATE_SUPPORT_REQUEST_MUTATION,
        { id: request.id, input: { status, internalNote: note } },
      );
      // Closes, then the parent swaps the row and unmounts this dialog.
      exit.after(onSaved)(data.updateSupportRequest);
    } catch (e) {
      setError(adminErrorMessage(e, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={exit.open}
      onOpenChange={(open) => !open && exit.close(onClose)}
    >
      <DialogContent
        onExitComplete={exit.onExitComplete}
        closeLabel={t('common.close')}
      >
        <form onSubmit={save} noValidate className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t(`support.topics.${request.topic}`)}</DialogTitle>
            <DialogDescription>
              {t('admin.support.detail.received', {
                date: receivedAt(request.createdAt),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <section className="flex flex-col gap-1">
              <h3 className="text-label-sm font-medium uppercase tracking-widest text-on-surface-variant">
                {t('admin.support.detail.contact')}
              </h3>
              <p className="font-medium text-on-background">{request.name}</p>
              <a
                href={replyHref(
                  request,
                  t('admin.support.detail.replySubject'),
                )}
                className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand-ink underline-offset-4 hover:underline"
              >
                <Mail aria-hidden className="size-4" />
                {request.email}
              </a>
              <p className="flex items-center gap-1.5 text-[13px] text-on-surface-variant">
                {request.userId ? (
                  <UserCheck aria-hidden className="size-3.5" />
                ) : null}
                {t(
                  request.userId
                    ? 'admin.support.detail.isUser'
                    : 'admin.support.detail.notUser',
                )}
                {request.locale
                  ? ` · ${t('admin.support.detail.language', { locale: request.locale.toUpperCase() })}`
                  : null}
              </p>
            </section>
            <section className="flex flex-col gap-1">
              <h3 className="text-label-sm font-medium uppercase tracking-widest text-on-surface-variant">
                {t('admin.support.detail.message')}
              </h3>
              <p className="rounded-xl bg-track p-3 text-sm leading-relaxed break-words whitespace-pre-wrap text-on-background">
                {request.message}
              </p>
            </section>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-status`}>
                {t('admin.support.detail.status')}
              </Label>
              <Select
                value={status}
                onValueChange={(v) => setStatus(v as SupportStatus)}
              >
                <SelectTrigger id={`${id}-status`} className="min-h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORT_STATUSES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`admin.support.statuses.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Textarea
              label={t('admin.support.detail.note')}
              hint={t('admin.support.detail.noteHint')}
              value={note}
              maxLength={NOTE_MAX}
              rows={3}
              onChange={(e) => setNote(e.target.value)}
            />
            {error ? (
              <p role="alert" className="text-[13px] text-expense">
                {error}
              </p>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {t('common.cancel')}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="secondary"
              disabled={saving || !changed}
            >
              {saving
                ? t('admin.support.detail.saving')
                : t('admin.support.detail.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
